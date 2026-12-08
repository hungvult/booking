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
import { UpdateCatalogStatusDto } from "../../common/dto/update-status.dto";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  parseIsoTimestamp,
  resolveUtcDateRange,
} from "../../common/utils/date-range.util";
import {
  isPostgresExclusionViolationError,
  isPrismaRecordNotFoundError,
} from "../../common/utils/prisma-error.util";
import {
  computeRemainingSeats,
  computeScheduleAvailability,
} from "../../common/utils/schedule-availability.util";
import { CreateScheduleDto } from "./dto/create-schedule.dto";
import {
  ManageListSchedulesQueryDto,
  PublicListSchedulesQueryDto,
} from "./dto/list-schedules-query.dto";
import {
  PaginatedSchedulesResponseDto,
  ScheduleSummaryDto,
} from "./dto/schedules-response.dto";
import { UpdateScheduleDto } from "./dto/update-schedule.dto";

const SCHEDULE_SELECT = {
  id: true,
  serviceUnitId: true,
  serviceId: true,
  startTime: true,
  endTime: true,
  capacity: true,
  bookedCount: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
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
} satisfies Prisma.ScheduleSelect;

interface ScheduleRow {
  id: string;
  serviceUnitId: string;
  serviceId: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  serviceUnit: {
    id: string;
    name: string;
    isActive: boolean;
  };
  service: {
    id: string;
    name: string;
    durationMinutes: number;
    price: number;
    bookingMode: BookingMode;
    isActive: boolean;
    provider: {
      id: string;
      name: string;
      isActive: boolean;
    };
    category: {
      id: string;
      name: string;
      slug: string;
      isActive: boolean;
    };
  };
}

@Injectable()
export class SchedulesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns upcoming active schedules with derived `OPEN`/`FULL` availability and remaining seats. */
  async listPublic(
    query: PublicListSchedulesQueryDto,
  ): Promise<PaginatedSchedulesResponseDto> {
    return this.listWithFilter(query, true);
  }

  /** Returns all matching schedules (past, disabled, full, open) for staff/admin management. */
  async listManage(
    query: ManageListSchedulesQueryDto,
  ): Promise<PaginatedSchedulesResponseDto> {
    return this.listWithFilter(query, false);
  }

  /** Returns an active schedule slot by ID if its unit, service, provider, and category are active. */
  async findPublicById(id: string): Promise<ScheduleSummaryDto> {
    const row = await this.prisma.schedule.findFirst({
      where: {
        id: id.toLowerCase(),
        isActive: true,
        serviceUnit: { isActive: true },
        service: {
          isActive: true,
          provider: { isActive: true },
          category: { isActive: true },
        },
      },
      select: SCHEDULE_SELECT,
    });

    if (!row) {
      throw this.notFound();
    }
    return this.toSummaryDto(row);
  }

  /**
   * Creates a discrete schedule slot for an active ServiceUnit. Defaults `endTime` from
   * `service.durationMinutes` and `capacity` from `service.capacity`, enforcing per-unit non-overlap.
   */
  async create(dto: CreateScheduleDto): Promise<ScheduleSummaryDto> {
    const serviceUnitId = dto.serviceUnitId.toLowerCase();
    const unit = await this.prisma.serviceUnit.findUnique({
      where: { id: serviceUnitId },
      select: {
        id: true,
        isActive: true,
        service: {
          select: {
            id: true,
            durationMinutes: true,
            capacity: true,
            isActive: true,
            provider: { select: { isActive: true } },
            category: { select: { isActive: true } },
          },
        },
      },
    });

    if (!unit) {
      throw new NotFoundException({
        code: "SERVICE_UNIT_NOT_FOUND",
        message: "Service unit not found",
      });
    }
    if (!unit.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_SERVICE_UNIT",
        message: "Cannot create schedule for an inactive service unit",
      });
    }
    if (!unit.service.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_SERVICE",
        message: "Cannot create schedule for an inactive service",
      });
    }
    if (!unit.service.provider.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_PROVIDER",
        message: "Cannot create schedule for an inactive provider",
      });
    }
    if (!unit.service.category.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_CATEGORY",
        message: "Cannot create schedule under an inactive category",
      });
    }

    const startTime = parseIsoTimestamp(dto.startTime, "startTime");
    const endTime =
      dto.endTime !== undefined
        ? parseIsoTimestamp(dto.endTime, "endTime")
        : new Date(startTime.getTime() + unit.service.durationMinutes * 60_000);

    this.assertEndAfterStart(startTime, endTime);

    try {
      const created = await this.prisma.schedule.create({
        data: {
          serviceUnitId,
          serviceId: unit.service.id,
          startTime,
          endTime,
          capacity: dto.capacity ?? unit.service.capacity,
          bookedCount: 0,
          isActive: true,
        },
        select: SCHEDULE_SELECT,
      });

      return this.toSummaryDto(created);
    } catch (error: unknown) {
      if (isPostgresExclusionViolationError(error)) {
        throw this.overlapConflict();
      }
      throw error;
    }
  }

  /** Updates mutable schedule windows and capacity under row lock (`capacity >= bookedCount`). */
  async update(
    id: string,
    dto: UpdateScheduleDto,
  ): Promise<ScheduleSummaryDto> {
    const targetId = id.toLowerCase();

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw<
          Array<{ id: string }>
        >`SELECT id FROM schedules WHERE id = ${targetId}::uuid FOR UPDATE`;

        const existing = await tx.schedule.findUnique({
          where: { id: targetId },
          select: {
            id: true,
            startTime: true,
            endTime: true,
            capacity: true,
            bookedCount: true,
          },
        });

        if (!existing) {
          throw this.notFound();
        }

        const nextStartTime =
          dto.startTime !== undefined
            ? parseIsoTimestamp(dto.startTime, "startTime")
            : existing.startTime;
        const nextEndTime =
          dto.endTime !== undefined
            ? parseIsoTimestamp(dto.endTime, "endTime")
            : existing.endTime;

        this.assertEndAfterStart(nextStartTime, nextEndTime);

        const isTimeChanged =
          nextStartTime.getTime() !== existing.startTime.getTime() ||
          nextEndTime.getTime() !== existing.endTime.getTime();
        if (isTimeChanged) {
          const anyBooking = await tx.booking.findFirst({
            where: { scheduleId: targetId },
            select: { id: true },
          });
          if (anyBooking) {
            throw new ConflictException({
              code: "SCHEDULE_HAS_BOOKINGS",
              message: "Cannot modify schedule time window when bookings exist",
            });
          }
        }

        const isCapacityChanged =
          dto.capacity !== undefined && dto.capacity !== existing.capacity;
        if (isCapacityChanged) {
          const exclusiveBooking = await tx.booking.findFirst({
            where: {
              scheduleId: targetId,
              isExclusive: true,
              status: {
                in: [
                  BookingStatus.PENDING,
                  BookingStatus.CONFIRMED,
                  BookingStatus.COMPLETED,
                ],
              },
            },
            select: { id: true },
          });
          if (exclusiveBooking) {
            throw new ConflictException({
              code: "EXCLUSIVE_BOOKING_EXISTS",
              message:
                "Cannot modify capacity when an exclusive booking exists",
            });
          }
        }

        if (dto.capacity !== undefined && dto.capacity < existing.bookedCount) {
          throw new BadRequestException({
            code: "CAPACITY_BELOW_BOOKED",
            message: "Schedule capacity cannot be less than bookedCount",
          });
        }

        const updated = await tx.schedule.update({
          where: { id: targetId },
          data: {
            ...(dto.startTime !== undefined
              ? { startTime: nextStartTime }
              : {}),
            ...(dto.endTime !== undefined ? { endTime: nextEndTime } : {}),
            ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          },
          select: SCHEDULE_SELECT,
        });

        return this.toSummaryDto(updated);
      });
    } catch (error: unknown) {
      if (isPostgresExclusionViolationError(error)) {
        throw this.overlapConflict();
      }
      throw error;
    }
  }

  /** Soft-activates or deactivates a schedule slot, enforcing active unit and overlap checks on activation. */
  async updateStatus(
    id: string,
    dto: UpdateCatalogStatusDto,
  ): Promise<ScheduleSummaryDto> {
    const targetId = id.toLowerCase();

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.schedule.findUnique({
          where: { id: targetId },
          select: {
            id: true,
            serviceUnit: { select: { isActive: true } },
          },
        });

        if (!existing) {
          throw this.notFound();
        }

        if (dto.isActive === true && !existing.serviceUnit.isActive) {
          throw new BadRequestException({
            code: "INACTIVE_SERVICE_UNIT",
            message: "Cannot activate schedule for an inactive service unit",
          });
        }

        const updated = await tx.schedule.update({
          where: { id: targetId },
          data: { isActive: dto.isActive },
          select: SCHEDULE_SELECT,
        });
        return this.toSummaryDto(updated);
      });
    } catch (error: unknown) {
      if (isPostgresExclusionViolationError(error)) {
        throw this.overlapConflict();
      }
      if (isPrismaRecordNotFoundError(error)) {
        throw this.notFound();
      }
      throw error;
    }
  }

  private async listWithFilter(
    query: PublicListSchedulesQueryDto & { isActive?: boolean },
    publicOnly: boolean,
  ): Promise<PaginatedSchedulesResponseDto> {
    const { fromDate, toDate } = resolveUtcDateRange(query.from, query.to);

    const now = new Date();
    const startTimeFilter: Prisma.DateTimeFilter | undefined = publicOnly
      ? {
          gt: now,
          ...(fromDate && fromDate > now ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        }
      : fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    const serviceRelationFilter: Prisma.ServiceWhereInput = {
      ...(publicOnly
        ? {
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          }
        : {}),
      ...(query.providerId
        ? { providerId: query.providerId.toLowerCase() }
        : {}),
    };

    const where: Prisma.ScheduleWhereInput = {
      ...(publicOnly
        ? { isActive: true, serviceUnit: { isActive: true } }
        : query.isActive !== undefined
          ? { isActive: query.isActive }
          : {}),
      ...(query.serviceId ? { serviceId: query.serviceId.toLowerCase() } : {}),
      ...(query.serviceUnitId
        ? { serviceUnitId: query.serviceUnitId.toLowerCase() }
        : {}),
      ...(startTimeFilter ? { startTime: startTimeFilter } : {}),
      ...(Object.keys(serviceRelationFilter).length > 0
        ? { service: serviceRelationFilter }
        : {}),
    };

    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      this.prisma.schedule.findMany({
        where,
        select: SCHEDULE_SELECT,
        orderBy: [{ startTime: "asc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.schedule.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toSummaryDto(row)),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  private toSummaryDto(row: ScheduleRow): ScheduleSummaryDto {
    return {
      id: row.id,
      serviceUnitId: row.serviceUnitId,
      serviceId: row.serviceId,
      startTime: row.startTime,
      endTime: row.endTime,
      capacity: row.capacity,
      bookedCount: row.bookedCount,
      remainingSeats: computeRemainingSeats(row.capacity, row.bookedCount),
      isActive: row.isActive,
      availability: computeScheduleAvailability(
        row.isActive,
        row.capacity,
        row.bookedCount,
      ),
      serviceUnit: row.serviceUnit,
      service: row.service,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private assertEndAfterStart(startTime: Date, endTime: Date): void {
    if (endTime <= startTime) {
      throw new BadRequestException({
        code: "INVALID_SCHEDULE_TIME",
        message: "endTime must be after startTime",
      });
    }
  }

  private overlapConflict(): ConflictException {
    return new ConflictException({
      code: "SCHEDULE_OVERLAP",
      message: "Schedule overlaps an existing active slot in this unit",
    });
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: "SCHEDULE_NOT_FOUND",
      message: "Schedule not found",
    });
  }
}
