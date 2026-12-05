import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Public, RequirePermissions } from "../../common/auth/auth.decorators";
import { UpdateCatalogStatusDto } from "../../common/dto/update-status.dto";
import { CategoriesService } from "./categories.service";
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

@ApiTags("Categories")
@Controller("categories")
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "List active categories with pagination" })
  @ApiOkResponse({ type: PaginatedCategoriesResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameter" })
  listPublic(
    @Query() query: PublicListCategoriesQueryDto,
  ): Promise<PaginatedCategoriesResponseDto> {
    return this.categoriesService.listPublic(query);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Get("manage")
  @ApiOperation({
    summary: "List all categories for management with active filter",
  })
  @ApiOkResponse({ type: PaginatedCategoriesResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameter" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  listManage(
    @Query() query: ManageListCategoriesQueryDto,
  ): Promise<PaginatedCategoriesResponseDto> {
    return this.categoriesService.listManage(query);
  }

  @Public()
  @Get(":id")
  @ApiOperation({ summary: "Get an active category by ID" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: CategoryDto })
  @ApiBadRequestResponse({ description: "Invalid category ID" })
  @ApiNotFoundResponse({ description: "Category not found" })
  findPublicById(@Param("id", ParseUUIDPipe) id: string): Promise<CategoryDto> {
    return this.categoriesService.findPublicById(id);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Post()
  @ApiOperation({ summary: "Create a category with auto-derived slug" })
  @ApiCreatedResponse({ type: CategoryDto })
  @ApiBadRequestResponse({ description: "Invalid category payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiConflictResponse({ description: "Category name or slug already exists" })
  create(@Body() dto: CreateCategoryDto): Promise<CategoryDto> {
    return this.categoriesService.create(dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Patch(":id")
  @ApiOperation({ summary: "Update category name and re-derive slug" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: CategoryDto })
  @ApiBadRequestResponse({ description: "Invalid category ID or payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Category not found" })
  @ApiConflictResponse({ description: "Category name or slug already exists" })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryDto> {
    return this.categoriesService.update(id, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Patch(":id/status")
  @ApiOperation({ summary: "Activate or soft-deactivate a category" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: CategoryDto })
  @ApiBadRequestResponse({ description: "Invalid category ID or status" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Category not found" })
  updateStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateCatalogStatusDto,
  ): Promise<CategoryDto> {
    return this.categoriesService.updateStatus(id, dto);
  }
}
