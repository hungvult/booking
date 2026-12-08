import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  buildPaginationMeta,
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
} from "../../common/dto/pagination.dto";
import { UpdateCatalogStatusDto } from "../../common/dto/update-status.dto";
import { PrismaService } from "../../common/prisma/prisma.service";
import { parseIsoTimestamp } from "../../common/utils/date-range.util";
import {
  isPrismaRecordNotFoundError,
  isPrismaUniqueConstraintError,
} from "../../common/utils/prisma-error.util";
import {
  computeRemainingSeats,
  computeScheduleAvailability,
} from "../../common/utils/schedule-availability.util";
import { CreateServiceUnitDto } from "./dto/create-service-unit.dto";
import { CreateServiceDto } from "./dto/create-service.dto";
import {
  ManageListServicesQueryDto,
  PublicListServicesQueryDto,
} from "./dto/list-services-query.dto";
import { ServiceAvailabilityQueryDto } from "./dto/service-availability-query.dto";
import {
  PaginatedServicesResponseDto,
  ServiceAvailabilityResponseDto,
  ServiceDetailDto,
  ServiceSummaryDto,
  ServiceUnitSummaryDto,
  ServiceUpcomingScheduleDto,
} from "./dto/services-response.dto";
import { UpdateServiceUnitDto } from "./dto/update-service-unit.dto";
import { UpdateServiceDto } from "./dto/update-service.dto";

const SERVICE_UNIT_SELECT = {
  id: true,
  serviceId: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ServiceUnitSelect;

const SERVICE_UPCOMING_SCHEDULE_SELECT = {
  id: true,
  serviceUnitId: true,
  startTime: true,
  endTime: true,
  capacity: true,
  bookedCount: true,
  isActive: true,
} satisfies Prisma.ScheduleSelect;

function buildServiceSummarySelect(activeUnitsOnly: boolean) {
  return {
    id: true,
    providerId: true,
    categoryId: true,
    name: true,
    description: true,
    durationMinutes: true,
    price: true,
    capacity: true,
    bookingMode: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
    provider: {
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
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
    serviceUnits: {
      ...(activeUnitsOnly ? { where: { isActive: true } } : {}),
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: SERVICE_UNIT_SELECT,
    },
  } satisfies Prisma.ServiceSelect;
}

const SERVICE_PUBLIC_SUMMARY_SELECT = buildServiceSummarySelect(true);
const SERVICE_MANAGE_SUMMARY_SELECT = buildServiceSummarySelect(false);

const UPCOMING_SCHEDULE_SUMMARY_LIMIT = 50;
const AVAILABILITY_MAX_WINDOW_MS = 8 * 86_400_000;

interface UpcomingScheduleRow {
  id: string;
  serviceUnitId: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
}

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns active services (with active provider and category) matching catalog search and filters. */
  async listPublic(
    query: PublicListServicesQueryDto,
  ): Promise<PaginatedServicesResponseDto> {
    return this.listWithFilter(query, true);
  }

  /** Returns all services for staff/admin management with full filtering. */
  async listManage(
    query: ManageListServicesQueryDto,
  ): Promise<PaginatedServicesResponseDto> {
    return this.listWithFilter(query, false);
  }

  /** Returns an active service with provider/category details, active units, and upcoming active schedule slots. */
  async findPublicById(id: string): Promise<ServiceDetailDto> {
    const targetId = id.toLowerCase();
    const now = new Date();

    const service = await this.prisma.service.findFirst({
      where: {
        id: targetId,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      },
      select: {
        ...SERVICE_PUBLIC_SUMMARY_SELECT,
        schedules: {
          where: {
            isActive: true,
            startTime: { gt: now },
            serviceUnit: { isActive: true },
          },
          orderBy: [{ startTime: "asc" }, { id: "asc" }],
          take: UPCOMING_SCHEDULE_SUMMARY_LIMIT,
          select: SERVICE_UPCOMING_SCHEDULE_SELECT,
        },
      },
    });

    if (!service) {
      throw this.notFound();
    }

    const { schedules, ...summary } = service;
    return {
      ...summary,
      upcomingSchedules: schedules.map((slot) =>
        this.toUpcomingScheduleDto(slot),
      ),
    };
  }

  /** Returns active units and upcoming active slots for an active service within a bounded <= 8-day window. */
  async getPublicAvailability(
    id: string,
    query: ServiceAvailabilityQueryDto,
  ): Promise<ServiceAvailabilityResponseDto> {
    const from = parseIsoTimestamp(query.from, "from");
    const to = parseIsoTimestamp(query.to, "to");

    if (
      from >= to ||
      to.getTime() - from.getTime() > AVAILABILITY_MAX_WINDOW_MS
    ) {
      throw new BadRequestException({
        code: "INVALID_TIME_RANGE",
        message:
          "Availability window requires from < to and span of at most 8 days",
      });
    }

    const targetId = id.toLowerCase();
    const now = new Date();

    const service = await this.prisma.service.findFirst({
      where: {
        id: targetId,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      },
      select: {
        id: true,
        serviceUnits: {
          where: { isActive: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            isActive: true,
          },
        },
        schedules: {
          where: {
            isActive: true,
            serviceUnit: { isActive: true },
            startTime: {
              gt: now,
              ...(from > now ? { gte: from } : {}),
              lte: to,
            },
          },
          orderBy: [{ startTime: "asc" }, { id: "asc" }],
          select: SERVICE_UPCOMING_SCHEDULE_SELECT,
        },
      },
    });

    if (!service) {
      throw this.notFound();
    }

    return {
      serviceId: service.id,
      serviceUnits: service.serviceUnits,
      slots: service.schedules.map((slot) => this.toUpcomingScheduleDto(slot)),
    };
  }

  /** Creates a service bound to an active provider/category and provisions a Default active ServiceUnit. */
  async create(dto: CreateServiceDto): Promise<ServiceSummaryDto> {
    const providerId = dto.providerId.toLowerCase();
    const categoryId = dto.categoryId.toLowerCase();

    const [provider] = await Promise.all([
      this.prisma.provider.findUnique({
        where: { id: providerId },
        select: { id: true, isActive: true },
      }),
      this.assertAssignableCategory(categoryId),
    ]);

    if (!provider) {
      throw new NotFoundException({
        code: "PROVIDER_NOT_FOUND",
        message: "Provider not found",
      });
    }
    if (!provider.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_PROVIDER",
        message: "Cannot assign service to an inactive provider",
      });
    }

    await this.assertUniqueNameForProvider(providerId, dto.name);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.service.create({
          data: {
            providerId,
            categoryId,
            name: dto.name,
            description: dto.description ?? null,
            durationMinutes: dto.durationMinutes,
            price: dto.price,
            capacity: dto.capacity,
            bookingMode: dto.bookingMode,
            isActive: true,
          },
          select: { id: true },
        });
        await tx.serviceUnit.create({
          data: {
            serviceId: created.id,
            name: "Default",
            isActive: true,
          },
        });
        return tx.service.findUniqueOrThrow({
          where: { id: created.id },
          select: SERVICE_MANAGE_SUMMARY_SELECT,
        });
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw this.conflict();
      }
      throw error;
    }
  }

  /**
   * Updates mutable service attributes (`categoryId`, `name`, `description`, `durationMinutes`,
   * `price`, `capacity`, `bookingMode`). Changes to `durationMinutes` and `bookingMode` apply forward-only.
   */
  async update(id: string, dto: UpdateServiceDto): Promise<ServiceSummaryDto> {
    const targetId = id.toLowerCase();
    const existing = await this.prisma.service.findUnique({
      where: { id: targetId },
      select: { id: true, providerId: true, categoryId: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    let nextCategoryId: string | undefined;
    if (dto.categoryId !== undefined) {
      nextCategoryId = dto.categoryId.toLowerCase();
      await this.assertAssignableCategory(nextCategoryId, existing.categoryId);
    }

    if (dto.name !== undefined) {
      await this.assertUniqueNameForProvider(
        existing.providerId,
        dto.name,
        targetId,
      );
    }

    try {
      return await this.prisma.service.update({
        where: { id: targetId },
        data: {
          ...(nextCategoryId !== undefined
            ? { categoryId: nextCategoryId }
            : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.durationMinutes !== undefined
            ? { durationMinutes: dto.durationMinutes }
            : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          ...(dto.bookingMode !== undefined
            ? { bookingMode: dto.bookingMode }
            : {}),
        },
        select: SERVICE_MANAGE_SUMMARY_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw this.conflict();
      }
      if (isPrismaRecordNotFoundError(error)) {
        throw this.notFound();
      }
      throw error;
    }
  }

  /** Soft-activates or deactivates a service without altering existing schedules or bookings. */
  async updateStatus(
    id: string,
    dto: UpdateCatalogStatusDto,
  ): Promise<ServiceSummaryDto> {
    const targetId = id.toLowerCase();

    try {
      return await this.prisma.service.update({
        where: { id: targetId },
        data: { isActive: dto.isActive },
        select: SERVICE_MANAGE_SUMMARY_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaRecordNotFoundError(error)) {
        throw this.notFound();
      }
      throw error;
    }
  }

  /** Creates an active ServiceUnit under the specified service with case-insensitive name uniqueness. */
  async createUnit(
    serviceId: string,
    dto: CreateServiceUnitDto,
  ): Promise<ServiceUnitSummaryDto> {
    const targetServiceId = serviceId.toLowerCase();
    await this.assertServiceExists(targetServiceId);
    await this.assertUniqueUnitNameForService(targetServiceId, dto.name);

    try {
      return await this.prisma.serviceUnit.create({
        data: {
          serviceId: targetServiceId,
          name: dto.name,
          isActive: true,
        },
        select: SERVICE_UNIT_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw this.unitConflict();
      }
      throw error;
    }
  }

  /** Renames a ServiceUnit belonging to the specified service with case-insensitive uniqueness check. */
  async updateUnit(
    serviceId: string,
    unitId: string,
    dto: UpdateServiceUnitDto,
  ): Promise<ServiceUnitSummaryDto> {
    const targetServiceId = serviceId.toLowerCase();
    const targetUnitId = unitId.toLowerCase();
    await this.assertServiceExists(targetServiceId);
    await this.assertServiceUnitExists(targetServiceId, targetUnitId);
    await this.assertUniqueUnitNameForService(
      targetServiceId,
      dto.name,
      targetUnitId,
    );

    try {
      return await this.prisma.serviceUnit.update({
        where: { id: targetUnitId },
        data: { name: dto.name },
        select: SERVICE_UNIT_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw this.unitConflict();
      }
      if (isPrismaRecordNotFoundError(error)) {
        throw this.unitNotFound();
      }
      throw error;
    }
  }

  /** Soft-activates or deactivates a ServiceUnit belonging to the specified service. */
  async updateUnitStatus(
    serviceId: string,
    unitId: string,
    dto: UpdateCatalogStatusDto,
  ): Promise<ServiceUnitSummaryDto> {
    const targetServiceId = serviceId.toLowerCase();
    const targetUnitId = unitId.toLowerCase();
    await this.assertServiceExists(targetServiceId);
    await this.assertServiceUnitExists(targetServiceId, targetUnitId);

    try {
      return await this.prisma.serviceUnit.update({
        where: { id: targetUnitId },
        data: { isActive: dto.isActive },
        select: SERVICE_UNIT_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaRecordNotFoundError(error)) {
        throw this.unitNotFound();
      }
      throw error;
    }
  }

  private async assertAssignableCategory(
    categoryId: string,
    currentCategoryId?: string,
  ): Promise<void> {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true },
    });
    if (!category) {
      throw new NotFoundException({
        code: "CATEGORY_NOT_FOUND",
        message: "Category not found",
      });
    }
    const isKeepingExistingCategory =
      currentCategoryId !== undefined &&
      categoryId === currentCategoryId.toLowerCase();
    if (!category.isActive && !isKeepingExistingCategory) {
      throw new BadRequestException({
        code: "INACTIVE_CATEGORY",
        message: "Cannot assign service to an inactive category",
      });
    }
  }

  private async listWithFilter(
    query: PublicListServicesQueryDto & { isActive?: boolean },
    publicOnly: boolean,
  ): Promise<PaginatedServicesResponseDto> {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException({
        code: "INVALID_PRICE_RANGE",
        message: "minPrice cannot exceed maxPrice",
      });
    }

    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const skip = (page - 1) * limit;

    const priceFilter: Prisma.IntFilter | undefined =
      query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
            ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
          }
        : undefined;

    const categoryRelationFilter: Prisma.CategoryWhereInput = {
      ...(publicOnly ? { isActive: true } : {}),
      ...(query.categorySlug
        ? {
            slug: {
              equals: query.categorySlug.toLowerCase(),
              mode: "insensitive",
            },
          }
        : {}),
    };

    const where: Prisma.ServiceWhereInput = {
      ...(publicOnly
        ? {
            isActive: true,
            provider: { isActive: true },
          }
        : query.isActive !== undefined
          ? { isActive: query.isActive }
          : {}),
      ...(Object.keys(categoryRelationFilter).length > 0
        ? { category: categoryRelationFilter }
        : {}),
      ...(query.categoryId
        ? { categoryId: query.categoryId.toLowerCase() }
        : {}),
      ...(query.providerId
        ? { providerId: query.providerId.toLowerCase() }
        : {}),
      ...(query.bookingMode ? { bookingMode: query.bookingMode } : {}),
      ...(priceFilter ? { price: priceFilter } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { description: { contains: query.search, mode: "insensitive" } },
              {
                provider: {
                  name: { contains: query.search, mode: "insensitive" },
                },
              },
              {
                category: {
                  name: { contains: query.search, mode: "insensitive" },
                },
              },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        select: publicOnly
          ? SERVICE_PUBLIC_SUMMARY_SELECT
          : SERVICE_MANAGE_SUMMARY_SELECT,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.service.count({ where }),
    ]);

    return {
      data,
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  private toUpcomingScheduleDto(
    slot: UpcomingScheduleRow,
  ): ServiceUpcomingScheduleDto {
    return {
      id: slot.id,
      serviceUnitId: slot.serviceUnitId,
      startTime: slot.startTime,
      endTime: slot.endTime,
      capacity: slot.capacity,
      bookedCount: slot.bookedCount,
      remainingSeats: computeRemainingSeats(slot.capacity, slot.bookedCount),
      isActive: slot.isActive,
      availability: computeScheduleAvailability(
        slot.isActive,
        slot.capacity,
        slot.bookedCount,
      ),
    };
  }

  private async assertServiceExists(serviceId: string): Promise<void> {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      select: { id: true },
    });
    if (!service) {
      throw this.notFound();
    }
  }

  private async assertServiceUnitExists(
    serviceId: string,
    unitId: string,
  ): Promise<void> {
    const unit = await this.prisma.serviceUnit.findFirst({
      where: { id: unitId, serviceId },
      select: { id: true },
    });
    if (!unit) {
      throw this.unitNotFound();
    }
  }

  private async assertUniqueUnitNameForService(
    serviceId: string,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const collision = await this.prisma.serviceUnit.findFirst({
      where: {
        serviceId,
        name: { equals: name, mode: "insensitive" },
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      select: { id: true },
    });

    if (collision) {
      throw this.unitConflict();
    }
  }

  private async assertUniqueNameForProvider(
    providerId: string,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const collision = await this.prisma.service.findFirst({
      where: {
        providerId,
        name: { equals: name, mode: "insensitive" },
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      select: { id: true },
    });

    if (collision) {
      throw this.conflict();
    }
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: "SERVICE_NOT_FOUND",
      message: "Service not found",
    });
  }

  private conflict(): ConflictException {
    return new ConflictException({
      code: "SERVICE_ALREADY_EXISTS",
      message: "A service with this name already exists for this provider",
    });
  }

  private unitNotFound(): NotFoundException {
    return new NotFoundException({
      code: "SERVICE_UNIT_NOT_FOUND",
      message: "Service unit not found",
    });
  }

  private unitConflict(): ConflictException {
    return new ConflictException({
      code: "SERVICE_UNIT_ALREADY_EXISTS",
      message: "A unit with this name already exists for this service",
    });
  }
}
