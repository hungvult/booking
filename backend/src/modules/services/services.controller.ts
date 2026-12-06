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
import { ServicesService } from "./services.service";

@ApiTags("Services")
@Controller("services")
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "Search and filter active catalog services with pagination",
  })
  @ApiOkResponse({ type: PaginatedServicesResponseDto })
  @ApiBadRequestResponse({ description: "Invalid search or filter parameters" })
  listPublic(
    @Query() query: PublicListServicesQueryDto,
  ): Promise<PaginatedServicesResponseDto> {
    return this.servicesService.listPublic(query);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Get("manage")
  @ApiOperation({
    summary: "List all services for staff/admin management with filters",
  })
  @ApiOkResponse({ type: PaginatedServicesResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameters" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  listManage(
    @Query() query: ManageListServicesQueryDto,
  ): Promise<PaginatedServicesResponseDto> {
    return this.servicesService.listManage(query);
  }

  @Public()
  @Get(":id")
  @ApiOperation({
    summary: "Get active service details with upcoming schedule availability",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ServiceDetailDto })
  @ApiBadRequestResponse({ description: "Invalid service ID" })
  @ApiNotFoundResponse({ description: "Service not found" })
  findPublicById(
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ServiceDetailDto> {
    return this.servicesService.findPublicById(id);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Post()
  @ApiOperation({
    summary: "Create a service under an active provider and category",
  })
  @ApiCreatedResponse({ type: ServiceSummaryDto })
  @ApiBadRequestResponse({
    description: "Invalid payload or inactive relation",
  })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Provider or category not found" })
  @ApiConflictResponse({
    description: "Service name already exists for this provider",
  })
  create(@Body() dto: CreateServiceDto): Promise<ServiceSummaryDto> {
    return this.servicesService.create(dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Patch(":id")
  @ApiOperation({
    summary: "Update mutable service settings (providerId is immutable)",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ServiceSummaryDto })
  @ApiBadRequestResponse({
    description: "Invalid service ID, payload, or inactive category",
  })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Service or category not found" })
  @ApiConflictResponse({
    description: "Service name already exists for this provider",
  })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ): Promise<ServiceSummaryDto> {
    return this.servicesService.update(id, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Patch(":id/status")
  @ApiOperation({ summary: "Activate or soft-deactivate a service" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ServiceSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid service ID or status" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Service not found" })
  updateStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateCatalogStatusDto,
  ): Promise<ServiceSummaryDto> {
    return this.servicesService.updateStatus(id, dto);
  }
}
