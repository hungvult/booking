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
import { slugifyName } from "../../common/utils/slug.util";
import {
  CategoryDto,
  PaginatedCategoriesResponseDto,
} from "./dto/categories-response.dto";
import { CreateCategoryDto } from "./dto/create-category.dto";
import {
  ManageListCategoriesQueryDto,
  PublicListCategoriesQueryDto,
} from "./dto/list-categories-query.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";

const CATEGORY_SELECT = {
  id: true,
  name: true,
  slug: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CategorySelect;

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns active categories matching optional keyword search with pagination metadata. */
  async listPublic(
    query: PublicListCategoriesQueryDto,
  ): Promise<PaginatedCategoriesResponseDto> {
    return this.listWithFilter(
      this.buildWhere({ isActive: true, search: query.search }),
      query.page,
      query.limit,
    );
  }

  /** Returns all categories for staff/admin management filtered by active state or keyword. */
  async listManage(
    query: ManageListCategoriesQueryDto,
  ): Promise<PaginatedCategoriesResponseDto> {
    return this.listWithFilter(
      this.buildWhere({ isActive: query.isActive, search: query.search }),
      query.page,
      query.limit,
    );
  }

  /** Returns a single active category by ID or throws `404` when absent or inactive. */
  async findPublicById(id: string): Promise<CategoryDto> {
    const category = await this.prisma.category.findFirst({
      where: { id: id.toLowerCase(), isActive: true },
      select: CATEGORY_SELECT,
    });

    if (!category) {
      throw this.notFound();
    }
    return category;
  }

  /** Creates a category with a case-insensitively unique name and auto-derived slug. */
  async create(dto: CreateCategoryDto): Promise<CategoryDto> {
    const slug = this.deriveValidSlug(dto.name);
    await this.assertUniqueNameAndSlug(dto.name, slug);

    try {
      return await this.prisma.category.create({
        data: {
          name: dto.name,
          slug,
          isActive: true,
        },
        select: CATEGORY_SELECT,
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw this.conflict();
      }
      throw error;
    }
  }

  /** Updates category name and re-derives its URL slug atomically on rename. */
  async update(id: string, dto: UpdateCategoryDto): Promise<CategoryDto> {
    const targetId = id.toLowerCase();
    const slug = this.deriveValidSlug(dto.name);

    await this.assertExists(targetId);
    await this.assertUniqueNameAndSlug(dto.name, slug, targetId);

    try {
      return await this.prisma.category.update({
        where: { id: targetId },
        data: {
          name: dto.name,
          slug,
        },
        select: CATEGORY_SELECT,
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

  /** Soft-activates or deactivates a category. */
  async updateStatus(
    id: string,
    dto: UpdateCatalogStatusDto,
  ): Promise<CategoryDto> {
    const targetId = id.toLowerCase();
    await this.assertExists(targetId);

    try {
      return await this.prisma.category.update({
        where: { id: targetId },
        data: { isActive: dto.isActive },
        select: CATEGORY_SELECT,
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
  }): Prisma.CategoryWhereInput {
    return {
      ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
      ...(filters.search
        ? {
            OR: [
              { name: { contains: filters.search, mode: "insensitive" } },
              { slug: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
  }

  private async listWithFilter(
    where: Prisma.CategoryWhereInput,
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
  ): Promise<PaginatedCategoriesResponseDto> {
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        select: CATEGORY_SELECT,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.category.count({ where }),
    ]);

    return {
      data,
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  private deriveValidSlug(name: string): string {
    const slug = slugifyName(name);
    if (!slug) {
      throw new BadRequestException({
        code: "INVALID_CATEGORY_NAME",
        message: "Category name must contain alphanumeric characters",
      });
    }
    return slug;
  }

  private async assertExists(id: string): Promise<void> {
    const found = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) {
      throw this.notFound();
    }
  }

  private async assertUniqueNameAndSlug(
    name: string,
    slug: string,
    excludeId?: string,
  ): Promise<void> {
    const collision = await this.prisma.category.findFirst({
      where: {
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
        OR: [
          { name: { equals: name, mode: "insensitive" } },
          { slug: { equals: slug, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });
    if (collision) {
      throw this.conflict();
    }
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: "CATEGORY_NOT_FOUND",
      message: "Category not found",
    });
  }

  private conflict(): ConflictException {
    return new ConflictException({
      code: "CATEGORY_ALREADY_EXISTS",
      message: "A category with this name or slug already exists",
    });
  }
}
