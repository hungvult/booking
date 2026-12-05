import {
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
import { CreateProviderDto } from "./dto/create-provider.dto";
import {
  ManageListProvidersQueryDto,
  PublicListProvidersQueryDto,
} from "./dto/list-providers-query.dto";
import {
  PaginatedProvidersResponseDto,
  ProviderDto,
} from "./dto/providers-response.dto";
import { UpdateProviderDto } from "./dto/update-provider.dto";

const PROVIDER_SELECT = {
  id: true,
  name: true,
  address: true,
  phone: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProviderSelect;

@Injectable()
export class ProvidersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns active providers matching optional keyword search with pagination metadata. */
  async listPublic(
    query: PublicListProvidersQueryDto,
  ): Promise<PaginatedProvidersResponseDto> {
    return this.listWithFilter(
      this.buildWhere({ isActive: true, search: query.search }),
      query.page,
      query.limit,
    );
  }

  /** Returns all providers for staff/admin management filtered by active state or keyword. */
  async listManage(
    query: ManageListProvidersQueryDto,
  ): Promise<PaginatedProvidersResponseDto> {
    return this.listWithFilter(
      this.buildWhere({ isActive: query.isActive, search: query.search }),
      query.page,
      query.limit,
    );
  }

  /** Returns a single active provider by ID or throws `404` when absent or inactive. */
  async findPublicById(id: string): Promise<ProviderDto> {
    const provider = await this.prisma.provider.findFirst({
      where: { id: id.toLowerCase(), isActive: true },
      select: PROVIDER_SELECT,
    });

    if (!provider) {
      throw this.notFound();
    }
    return provider;
  }

  /** Creates a provider with case-insensitively unique name and optional contact fields. */
  async create(dto: CreateProviderDto): Promise<ProviderDto> {
    await this.assertUniqueName(dto.name);

    try {
      return await this.prisma.provider.create({
        data: {
          name: dto.name,
          address: dto.address ?? null,
          phone: dto.phone ?? null,
          isActive: true,
        },
        select: PROVIDER_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw this.conflict();
      }
      throw error;
    }
  }

  /** Updates provider details while enforcing case-insensitive name uniqueness. */
  async update(id: string, dto: UpdateProviderDto): Promise<ProviderDto> {
    const targetId = id.toLowerCase();
    await this.assertExists(targetId);

    if (dto.name !== undefined) {
      await this.assertUniqueName(dto.name, targetId);
    }

    try {
      return await this.prisma.provider.update({
        where: { id: targetId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        },
        select: PROVIDER_SELECT,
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

  /** Soft-activates or deactivates a provider. */
  async updateStatus(
    id: string,
    dto: UpdateCatalogStatusDto,
  ): Promise<ProviderDto> {
    const targetId = id.toLowerCase();
    await this.assertExists(targetId);

    try {
      return await this.prisma.provider.update({
        where: { id: targetId },
        data: { isActive: dto.isActive },
        select: PROVIDER_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaRecordNotFoundError(error)) {
        throw this.notFound();
      }
      throw error;
    }
  }

  private buildWhere(filters: {
    isActive?: boolean;
    search?: string;
  }): Prisma.ProviderWhereInput {
    return {
      ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
      ...(filters.search
        ? {
            OR: [
              { name: { contains: filters.search, mode: "insensitive" } },
              { address: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
  }

  private async listWithFilter(
    where: Prisma.ProviderWhereInput,
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
  ): Promise<PaginatedProvidersResponseDto> {
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prisma.provider.findMany({
        where,
        select: PROVIDER_SELECT,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.provider.count({ where }),
    ]);

    return {
      data,
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  private async assertExists(id: string): Promise<void> {
    const found = await this.prisma.provider.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) {
      throw this.notFound();
    }
  }

  private async assertUniqueName(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const collision = await this.prisma.provider.findFirst({
      where: {
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
        name: { equals: name, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (collision) {
      throw this.conflict();
    }
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: "PROVIDER_NOT_FOUND",
      message: "Provider not found",
    });
  }

  private conflict(): ConflictException {
    return new ConflictException({
      code: "PROVIDER_ALREADY_EXISTS",
      message: "A provider with this name already exists",
    });
  }
}
