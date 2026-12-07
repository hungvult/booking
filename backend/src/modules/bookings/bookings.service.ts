import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { BookingMode, BookingStatus, Prisma } from "@prisma/client";
import {
  buildPaginationMeta,
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
} from "../../common/dto/pagination.dto";
import { PrismaService } from "../../common/prisma/prisma.service";
import { resolveUtcDateRange } from "../../common/utils/date-range.util";
import {
  calculateCustomerCancellationFee,
  mapBookingToSummaryDto,
  resolveBookingAllocation,
  toSafeVndNumber,
} from "./booking-policy.util";
import {
  BatchBookingResponseDto,
  BookingSummaryDto,
  PaginatedBookingsResponseDto,
} from "./dto/bookings-response.dto";
import { CreateBatchBookingDto } from "./dto/create-batch-booking.dto";
import { CreateBookingDto } from "./dto/create-booking.dto";
import {
  ListMyBookingsQueryDto,
  ManageListBookingsQueryDto,
} from "./dto/list-bookings-query.dto";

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
      serviceUnitId: true,
      serviceId: true,
      startTime: true,
      endTime: true,
      capacity: true,
      bookedCount: true,
      isActive: true,
      serviceUnit: {
        select: {
          id: true,
          name: true,
          isActive: true,
        },
      },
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

const BOOKABLE_SCHEDULE_SELECT = {
  id: true,
  startTime: true,
  endTime: true,
  capacity: true,
  bookedCount: true,
  isActive: true,
  serviceUnit: { select: { isActive: true } },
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
} satisfies Prisma.ScheduleSelect;

interface BookableScheduleSnapshot {
  id: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
  serviceUnit: { isActive: boolean };
  service: {
    id: string;
    price: number;
    bookingMode: BookingMode;
    isActive: boolean;
    provider: { isActive: boolean };
    category: { isActive: boolean };
  };
}

type StaffTransitionAction = "confirm" | "reject" | "complete" | "cancel";

interface StaffTransitionRule {
  allowedFrom: readonly BookingStatus[];
  nextStatus: BookingStatus;
  releaseSeats: boolean;
  verb: string;
  buildAuditData: (
    actorId: string,
    now: Date,
  ) => Omit<Prisma.BookingUncheckedUpdateInput, "status">;
}

const STAFF_TRANSITION_RULES: Record<
  StaffTransitionAction,
  StaffTransitionRule
> = {
  confirm: {
    allowedFrom: [BookingStatus.PENDING],
    nextStatus: BookingStatus.CONFIRMED,
    releaseSeats: false,
    verb: "confirm",
    buildAuditData: (actorId) => ({
      processedById: actorId,
    }),
  },
  reject: {
    allowedFrom: [BookingStatus.PENDING],
    nextStatus: BookingStatus.REJECTED,
    releaseSeats: true,
    verb: "reject",
    buildAuditData: (actorId) => ({
      processedById: actorId,
    }),
  },
  complete: {
    allowedFrom: [BookingStatus.CONFIRMED],
    nextStatus: BookingStatus.COMPLETED,
    releaseSeats: false,
    verb: "complete",
    buildAuditData: (actorId) => ({
      processedById: actorId,
    }),
  },
  cancel: {
    allowedFrom: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
    nextStatus: BookingStatus.CANCELLED,
    releaseSeats: true,
    verb: "cancel",
    buildAuditData: (actorId, now) => ({
      cancellationFee: 0n,
      cancelledById: actorId,
      cancelledAt: now,
    }),
  },
};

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
      await this.lockSchedule(tx, normalizedScheduleId);

      const schedule = await tx.schedule.findUnique({
        where: { id: normalizedScheduleId },
        select: BOOKABLE_SCHEDULE_SELECT,
      });

      if (!schedule) {
        throw this.scheduleNotFound();
      }

      const { summary } = await this.reserveAndCreateBooking(
        tx,
        normalizedCustomerId,
        schedule,
        dto,
        new Date(),
      );
      return summary;
    });
  }

  /**
   * Atomically creates `1:1` `PENDING` bookings for 1..20 unique schedules under ascending
   * `FOR UPDATE` row locks, returning bookings in input order and total VND amount.
   */
  async createBatch(
    customerId: string,
    dto: CreateBatchBookingDto,
  ): Promise<BatchBookingResponseDto> {
    const normalizedCustomerId = customerId.toLowerCase();
    const normalizedItems: CreateBookingDto[] = dto.items.map((item) => ({
      scheduleId: item.scheduleId.toLowerCase(),
      quantity: item.quantity,
      isExclusive: item.isExclusive,
    }));
    const uniqueIds = new Set(normalizedItems.map((item) => item.scheduleId));
    if (uniqueIds.size !== normalizedItems.length) {
      throw new BadRequestException({
        code: "DUPLICATE_SCHEDULE_IN_BATCH",
        message:
          "Duplicate scheduleId entries are not allowed in a batch booking",
      });
    }

    const sortedIds = [...uniqueIds].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM schedules WHERE id = ANY(${sortedIds}::uuid[]) ORDER BY id ASC FOR UPDATE`;

      const schedules = await tx.schedule.findMany({
        where: { id: { in: sortedIds } },
        select: BOOKABLE_SCHEDULE_SELECT,
      });
      const scheduleById = new Map(
        schedules.map((schedule) => [schedule.id, schedule]),
      );

      for (const item of normalizedItems) {
        if (!scheduleById.has(item.scheduleId)) {
          throw this.scheduleNotFound();
        }
      }

      const now = new Date();
      const bookings: BookingSummaryDto[] = [];
      let totalAmountBigInt = 0n;

      for (const item of normalizedItems) {
        const schedule = scheduleById.get(item.scheduleId)!;
        const { summary, totalPrice } = await this.reserveAndCreateBooking(
          tx,
          normalizedCustomerId,
          schedule,
          item,
          now,
        );
        bookings.push(summary);
        totalAmountBigInt += totalPrice;
      }

      return {
        bookings,
        totalAmount: toSafeVndNumber(totalAmountBigInt),
      };
    });
  }

  /** Lists bookings placed by the authenticated customer with optional status and `bookedAt` filtering. */
  async listMine(
    customerId: string,
    query: ListMyBookingsQueryDto,
  ): Promise<PaginatedBookingsResponseDto> {
    return this.listWithFilter(query, {
      customerId: customerId.toLowerCase(),
    });
  }

  /** Lists all bookings for staff/admin queue management with optional status, entity, and `bookedAt` filters. */
  async listManage(
    query: ManageListBookingsQueryDto,
  ): Promise<PaginatedBookingsResponseDto> {
    const scheduleFilter: Prisma.ScheduleWhereInput = {
      ...(query.serviceId ? { serviceId: query.serviceId.toLowerCase() } : {}),
      ...(query.serviceUnitId
        ? { serviceUnitId: query.serviceUnitId.toLowerCase() }
        : {}),
      ...(query.providerId
        ? { service: { providerId: query.providerId.toLowerCase() } }
        : {}),
    };

    return this.listWithFilter(query, {
      ...(query.customerId
        ? { customerId: query.customerId.toLowerCase() }
        : {}),
      ...(query.scheduleId
        ? { scheduleId: query.scheduleId.toLowerCase() }
        : {}),
      ...(Object.keys(scheduleFilter).length > 0
        ? { schedule: scheduleFilter }
        : {}),
    });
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

  /** Returns any booking by ID for staff/admin queue inspection. */
  async findManageById(id: string): Promise<BookingSummaryDto> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: id.toLowerCase() },
      select: BOOKING_SUMMARY_SELECT,
    });

    if (!booking) {
      throw this.bookingNotFound();
    }

    return mapBookingToSummaryDto(booking);
  }

  /** Confirms a `PENDING` booking as staff/admin without wall-clock restrictions. */
  async confirmByStaff(
    id: string,
    actorId: string,
  ): Promise<BookingSummaryDto> {
    return this.transitionByStaff(id, actorId, "confirm");
  }

  /** Rejects a `PENDING` booking as staff/admin, releasing its reserved seats at 0% fee. */
  async rejectByStaff(id: string, actorId: string): Promise<BookingSummaryDto> {
    return this.transitionByStaff(id, actorId, "reject");
  }

  /** Marks a `CONFIRMED` booking as `COMPLETED` as staff/admin. */
  async completeByStaff(
    id: string,
    actorId: string,
  ): Promise<BookingSummaryDto> {
    return this.transitionByStaff(id, actorId, "complete");
  }

  /**
   * Cancels a `PENDING` or `CONFIRMED` booking as staff/admin at 0% fee,
   * releasing reserved seats while preserving `processedById`.
   */
  async cancelByStaff(id: string, actorId: string): Promise<BookingSummaryDto> {
    return this.transitionByStaff(id, actorId, "cancel");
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
      await this.lockSchedule(tx, found.scheduleId);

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

  private async listWithFilter(
    query: ListMyBookingsQueryDto,
    extraWhere: Prisma.BookingWhereInput,
  ): Promise<PaginatedBookingsResponseDto> {
    const { fromDate, toDate } = resolveUtcDateRange(query.from, query.to);

    const bookedAtFilter: Prisma.DateTimeFilter | undefined =
      fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    const where: Prisma.BookingWhereInput = {
      ...extraWhere,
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

  private async transitionByStaff(
    id: string,
    actorId: string,
    action: StaffTransitionAction,
  ): Promise<BookingSummaryDto> {
    const targetId = id.toLowerCase();
    const normalizedActorId = actorId.toLowerCase();
    const rule = STAFF_TRANSITION_RULES[action];

    const found = await this.prisma.booking.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        scheduleId: true,
      },
    });

    if (!found) {
      throw this.bookingNotFound();
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockSchedule(tx, found.scheduleId);

      const booking = await tx.booking.findUnique({
        where: { id: found.id },
        select: {
          id: true,
          status: true,
          reservedSeats: true,
        },
      });

      if (!booking) {
        throw this.bookingNotFound();
      }

      if (!rule.allowedFrom.includes(booking.status)) {
        throw new ConflictException({
          code: "INVALID_BOOKING_TRANSITION",
          message: `Cannot ${rule.verb} a booking in ${booking.status} status`,
        });
      }

      if (rule.releaseSeats) {
        await tx.schedule.update({
          where: { id: found.scheduleId },
          data: {
            bookedCount: { decrement: booking.reservedSeats },
          },
        });
      }

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: rule.nextStatus,
          ...rule.buildAuditData(normalizedActorId, new Date()),
        },
        select: BOOKING_SUMMARY_SELECT,
      });

      return mapBookingToSummaryDto(updated);
    });
  }

  private async reserveAndCreateBooking(
    tx: Prisma.TransactionClient,
    customerId: string,
    schedule: BookableScheduleSnapshot,
    item: CreateBookingDto,
    now: Date,
  ): Promise<{ summary: BookingSummaryDto; totalPrice: bigint }> {
    this.assertActiveBookableSchedule(schedule, now);

    const allocation = resolveBookingAllocation({
      bookingMode: schedule.service.bookingMode,
      unitPrice: schedule.service.price,
      scheduleCapacity: schedule.capacity,
      bookedCount: schedule.bookedCount,
      quantity: item.quantity,
      requestedExclusive: item.isExclusive,
    });

    await tx.schedule.update({
      where: { id: schedule.id },
      data: {
        bookedCount: { increment: allocation.reservedSeats },
      },
    });

    const created = await tx.booking.create({
      data: {
        customerId,
        scheduleId: schedule.id,
        quantity: item.quantity,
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

    return {
      summary: mapBookingToSummaryDto(created),
      totalPrice: allocation.totalPrice,
    };
  }

  private async lockSchedule(
    tx: Prisma.TransactionClient,
    scheduleId: string,
  ): Promise<void> {
    await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM schedules WHERE id = ${scheduleId}::uuid FOR UPDATE`;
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
    if (!schedule.serviceUnit.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_SERVICE_UNIT",
        message: "Cannot book an inactive service unit",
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

  private scheduleNotFound(): NotFoundException {
    return new NotFoundException({
      code: "SCHEDULE_NOT_FOUND",
      message: "Schedule not found",
    });
  }

  private bookingNotFound(): NotFoundException {
    return new NotFoundException({
      code: "BOOKING_NOT_FOUND",
      message: "Booking not found",
    });
  }
}
