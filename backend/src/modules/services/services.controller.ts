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
} from "./dto/services-response.dto";
import { UpdateServiceUnitDto } from "./dto/update-service-unit.dto";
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

  @Public()
  @Get(":id/availability")
  @ApiOperation({
    summary:
      "Get active service units and upcoming slots within a bounded <= 8-day window",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ServiceAvailabilityResponseDto })
  @ApiBadRequestResponse({
    description: "Invalid service ID or availability time range",
  })
  @ApiNotFoundResponse({ description: "Service not found" })
  getPublicAvailability(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: ServiceAvailabilityQueryDto,
  ): Promise<ServiceAvailabilityResponseDto> {
    return this.servicesService.getPublicAvailability(id, query);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Post(":id/units")
  @ApiOperation({ summary: "Create a ServiceUnit under a service" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiCreatedResponse({ type: ServiceUnitSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid service ID or unit payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Service not found" })
  @ApiConflictResponse({
    description: "A unit with this name already exists for this service",
  })
  createUnit(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CreateServiceUnitDto,
  ): Promise<ServiceUnitSummaryDto> {
    return this.servicesService.createUnit(id, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Patch(":id/units/:unitId")
  @ApiOperation({ summary: "Rename a ServiceUnit under a service" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiParam({ name: "unitId", type: String, format: "uuid" })
  @ApiOkResponse({ type: ServiceUnitSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid IDs or unit payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Service or service unit not found" })
  @ApiConflictResponse({
    description: "A unit with this name already exists for this service",
  })
  updateUnit(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("unitId", ParseUUIDPipe) unitId: string,
    @Body() dto: UpdateServiceUnitDto,
  ): Promise<ServiceUnitSummaryDto> {
    return this.servicesService.updateUnit(id, unitId, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("service:manage")
  @Patch(":id/units/:unitId/status")
  @ApiOperation({ summary: "Activate or soft-deactivate a ServiceUnit" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiParam({ name: "unitId", type: String, format: "uuid" })
  @ApiOkResponse({ type: ServiceUnitSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid IDs or status payload" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing service:manage permission" })
  @ApiNotFoundResponse({ description: "Service or service unit not found" })
  updateUnitStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("unitId", ParseUUIDPipe) unitId: string,
    @Body() dto: UpdateCatalogStatusDto,
  ): Promise<ServiceUnitSummaryDto> {
    return this.servicesService.updateUnitStatus(id, unitId, dto);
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
