import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { BookingStatus, Prisma } from "@prisma/client";
import {
  buildPaginationMeta,
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
} from "../../common/dto/pagination.dto";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  calculateCustomerCancellationFee,
  mapBookingToSummaryDto,
  resolveBookingAllocation,
} from "./booking-policy.util";
import {
  BookingSummaryDto,
  PaginatedBookingsResponseDto,
} from "./dto/bookings-response.dto";
import { CreateBookingDto } from "./dto/create-booking.dto";
import { ListMyBookingsQueryDto } from "./dto/list-bookings-query.dto";

export const BOOKING_SUMMARY_SELECT = {
  id: true,
  customerId: true,
  scheduleId: true,
  processedById: true,
  cancelledById: true,
  quantity: true,
  isExclusive: true,
  reservedSeats: true,
  status: true,
  unitPrice: true,
  totalPrice: true,
  cancellationFee: true,
  bookedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  customer: {
    select: {
      id: true,
      email: true,
      fullName: true,
    },
  },
  schedule: {
    select: {
      id: true,
      serviceId: true,
      startTime: true,
      endTime: true,
      capacity: true,
      bookedCount: true,
      isActive: true,
      service: {
        select: {
          id: true,
          name: true,
          durationMinutes: true,
          price: true,
          bookingMode: true,
          isActive: true,
          provider: {
            select: {
              id: true,
              name: true,
              isActive: true,
            },
          },
          category: {
            select: {
              id: true,
              name: true,
              slug: true,
              isActive: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.BookingSelect;

interface BookableScheduleSnapshot {
  startTime: Date;
  isActive: boolean;
  service: {
    isActive: boolean;
    provider: { isActive: boolean };
    category: { isActive: boolean };
  };
}

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Atomically creates a `PENDING` booking under a schedule row lock (`FOR UPDATE`),
   * validating active targets, future `startTime`, booking-mode rules, and seat capacity.
   */
  async create(
    customerId: string,
    dto: CreateBookingDto,
  ): Promise<BookingSummaryDto> {
    const normalizedCustomerId = customerId.toLowerCase();
    const normalizedScheduleId = dto.scheduleId.toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM schedules WHERE id = ${normalizedScheduleId}::uuid FOR UPDATE`;

      const schedule = await tx.schedule.findUnique({
        where: { id: normalizedScheduleId },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          capacity: true,
          bookedCount: true,
          isActive: true,
          service: {
            select: {
              id: true,
              price: true,
              bookingMode: true,
              isActive: true,
              provider: { select: { isActive: true } },
              category: { select: { isActive: true } },
            },
          },
        },
      });

      if (!schedule) {
        throw new NotFoundException({
          code: "SCHEDULE_NOT_FOUND",
          message: "Schedule not found",
        });
      }

      const now = new Date();
      this.assertActiveBookableSchedule(schedule, now);

      const allocation = resolveBookingAllocation({
        bookingMode: schedule.service.bookingMode,
        unitPrice: schedule.service.price,
        scheduleCapacity: schedule.capacity,
        bookedCount: schedule.bookedCount,
        quantity: dto.quantity,
        requestedExclusive: dto.isExclusive,
      });

      await tx.schedule.update({
        where: { id: schedule.id },
        data: {
          bookedCount: { increment: allocation.reservedSeats },
        },
      });

      const created = await tx.booking.create({
        data: {
          customerId: normalizedCustomerId,
          scheduleId: schedule.id,
          quantity: dto.quantity,
          isExclusive: allocation.isExclusive,
          reservedSeats: allocation.reservedSeats,
          status: BookingStatus.PENDING,
          unitPrice: schedule.service.price,
          totalPrice: allocation.totalPrice,
          cancellationFee: 0n,
          bookedAt: now,
        },
        select: BOOKING_SUMMARY_SELECT,
      });

      return mapBookingToSummaryDto(created);
    });
  }

  /** Lists bookings placed by the authenticated customer with optional status and `bookedAt` filtering. */
  async listMine(
    customerId: string,
    query: ListMyBookingsQueryDto,
  ): Promise<PaginatedBookingsResponseDto> {
    const fromDate = query.from
      ? this.parseIsoTimestamp(query.from, "from")
      : undefined;
    const toDate = query.to
      ? this.parseIsoTimestamp(query.to, "to")
      : undefined;

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException({
        code: "INVALID_TIME_RANGE",
        message: "from timestamp must be before or equal to to timestamp",
      });
    }

    const bookedAtFilter: Prisma.DateTimeFilter | undefined =
      fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    const where: Prisma.BookingWhereInput = {
      customerId: customerId.toLowerCase(),
      ...(query.status !== undefined ? { status: query.status } : {}),
      ...(bookedAtFilter ? { bookedAt: bookedAtFilter } : {}),
    };

    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        select: BOOKING_SUMMARY_SELECT,
        orderBy: [{ bookedAt: "desc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      data: rows.map(mapBookingToSummaryDto),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  /** Returns a booking owned by the customer, throwing `404` for missing or non-owned IDs. */
  async findMineById(
    customerId: string,
    id: string,
  ): Promise<BookingSummaryDto> {
    const booking = await this.prisma.booking.findFirst({
      where: {
        id: id.toLowerCase(),
        customerId: customerId.toLowerCase(),
      },
      select: BOOKING_SUMMARY_SELECT,
    });

    if (!booking) {
      throw this.bookingNotFound();
    }

    return mapBookingToSummaryDto(booking);
  }

  /**
   * Cancels an owned `PENDING` or `CONFIRMED` booking before `startTime` under `schedules -> bookings`
   * lock order, releasing reserved seats and preserving `processedById`.
   */
  async cancelMine(customerId: string, id: string): Promise<BookingSummaryDto> {
    const targetId = id.toLowerCase();
    const normalizedCustomerId = customerId.toLowerCase();

    const found = await this.prisma.booking.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        customerId: true,
        scheduleId: true,
      },
    });

    if (!found || found.customerId.toLowerCase() !== normalizedCustomerId) {
      throw this.bookingNotFound();
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM schedules WHERE id = ${found.scheduleId}::uuid FOR UPDATE`;

      const booking = await tx.booking.findFirst({
        where: {
          id: found.id,
          customerId: found.customerId,
        },
        select: {
          id: true,
          status: true,
          totalPrice: true,
          reservedSeats: true,
          schedule: {
            select: {
              id: true,
              startTime: true,
            },
          },
        },
      });

      if (!booking) {
        throw this.bookingNotFound();
      }

      const now = new Date();
      const cancellationFee = calculateCustomerCancellationFee({
        status: booking.status,
        totalPrice: booking.totalPrice,
        slotStartTime: booking.schedule.startTime,
        now,
      });

      await tx.schedule.update({
        where: { id: booking.schedule.id },
        data: {
          bookedCount: { decrement: booking.reservedSeats },
        },
      });

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: BookingStatus.CANCELLED,
          cancellationFee,
          cancelledById: found.customerId,
          cancelledAt: now,
        },
        select: BOOKING_SUMMARY_SELECT,
      });

      return mapBookingToSummaryDto(updated);
    });
  }

  private assertActiveBookableSchedule(
    schedule: BookableScheduleSnapshot,
    now: Date,
  ): void {
    if (!schedule.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_SCHEDULE",
        message: "Cannot book an inactive schedule",
      });
    }
    if (!schedule.service.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_SERVICE",
        message: "Cannot book an inactive service",
      });
    }
    if (!schedule.service.provider.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_PROVIDER",
        message: "Cannot book a service for an inactive provider",
      });
    }
    if (!schedule.service.category.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_CATEGORY",
        message: "Cannot book a service under an inactive category",
      });
    }
    if (schedule.startTime <= now) {
      throw new BadRequestException({
        code: "PAST_SCHEDULE",
        message: "Cannot book a past or already started schedule",
      });
    }
  }

  private parseIsoTimestamp(raw: string, fieldName: string): Date {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException({
        code: "INVALID_TIMESTAMP",
        message: `${fieldName} must be a valid ISO-8601 timestamp`,
      });
    }
    return parsed;
  }

  private bookingNotFound(): NotFoundException {
    return new NotFoundException({
      code: "BOOKING_NOT_FOUND",
      message: "Booking not found",
    });
  }
}
