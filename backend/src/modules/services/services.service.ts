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
import {
  isPrismaRecordNotFoundError,
  isPrismaUniqueConstraintError,
} from "../../common/utils/prisma-error.util";
import {
  computeRemainingSeats,
  computeScheduleAvailability,
} from "../../common/utils/schedule-availability.util";
import { CreateServiceDto } from "./dto/create-service.dto";
import {
  ManageListServicesQueryDto,
  PublicListServicesQueryDto,
} from "./dto/list-services-query.dto";
import {
  PaginatedServicesResponseDto,
  ServiceDetailDto,
  ServiceSummaryDto,
} from "./dto/services-response.dto";
import { UpdateServiceDto } from "./dto/update-service.dto";

const SERVICE_SUMMARY_SELECT = {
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
} satisfies Prisma.ServiceSelect;

const UPCOMING_SCHEDULE_SUMMARY_LIMIT = 50;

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

  /** Returns an active service with provider/category details and upcoming active schedule slots. */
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
        ...SERVICE_SUMMARY_SELECT,
        schedules: {
          where: {
            isActive: true,
            startTime: { gt: now },
          },
          orderBy: [{ startTime: "asc" }, { id: "asc" }],
          take: UPCOMING_SCHEDULE_SUMMARY_LIMIT,
          select: {
            id: true,
            startTime: true,
            endTime: true,
            capacity: true,
            bookedCount: true,
            isActive: true,
          },
        },
      },
    });

    if (!service) {
      throw this.notFound();
    }

    const { schedules, ...summary } = service;
    return {
      ...summary,
      upcomingSchedules: schedules.map((slot) => ({
        id: slot.id,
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
      })),
    };
  }

  /** Creates a service bound to an active provider and active category with per-provider unique name. */
  async create(dto: CreateServiceDto): Promise<ServiceSummaryDto> {
    const providerId = dto.providerId.toLowerCase();
    const categoryId = dto.categoryId.toLowerCase();

    const [provider, category] = await Promise.all([
      this.prisma.provider.findUnique({
        where: { id: providerId },
        select: { id: true, isActive: true },
      }),
      this.prisma.category.findUnique({
        where: { id: categoryId },
        select: { id: true, isActive: true },
      }),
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
    if (!category) {
      throw new NotFoundException({
        code: "CATEGORY_NOT_FOUND",
        message: "Category not found",
      });
    }
    if (!category.isActive) {
      throw new BadRequestException({
        code: "INACTIVE_CATEGORY",
        message: "Cannot assign service to an inactive category",
      });
    }

    await this.assertUniqueNameForProvider(providerId, dto.name);

    try {
      return await this.prisma.service.create({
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
        select: SERVICE_SUMMARY_SELECT,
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
      const category = await this.prisma.category.findUnique({
        where: { id: nextCategoryId },
        select: { id: true, isActive: true },
      });
      if (!category) {
        throw new NotFoundException({
          code: "CATEGORY_NOT_FOUND",
          message: "Category not found",
        });
      }
      if (
        !category.isActive &&
        nextCategoryId !== existing.categoryId.toLowerCase()
      ) {
        throw new BadRequestException({
          code: "INACTIVE_CATEGORY",
          message: "Cannot assign service to an inactive category",
        });
      }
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
        select: SERVICE_SUMMARY_SELECT,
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
    const existing = await this.prisma.service.findUnique({
      where: { id: targetId },
      select: { id: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    try {
      return await this.prisma.service.update({
        where: { id: targetId },
        data: { isActive: dto.isActive },
        select: SERVICE_SUMMARY_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaRecordNotFoundError(error)) {
        throw this.notFound();
      }
      throw error;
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
        select: SERVICE_SUMMARY_SELECT,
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
}
