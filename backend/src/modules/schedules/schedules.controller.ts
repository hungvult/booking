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
import { SchedulesService } from "./schedules.service";

@ApiTags("Schedules")
@Controller("schedules")
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "List upcoming active schedule slots with derived availability",
  })
  @ApiOkResponse({ type: PaginatedSchedulesResponseDto })
  @ApiBadRequestResponse({
    description: "Invalid filter or time range parameters",
  })
  listPublic(
    @Query() query: PublicListSchedulesQueryDto,
  ): Promise<PaginatedSchedulesResponseDto> {
    return this.schedulesService.listPublic(query);
  }

  @ApiBearerAuth()
  @RequirePermissions("schedule:manage")
  @Get("manage")
  @ApiOperation({
    summary: "List all schedule slots for staff/admin management",
  })
  @ApiOkResponse({ type: PaginatedSchedulesResponseDto })
  @ApiBadRequestResponse({ description: "Invalid query parameters" })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing schedule:manage permission" })
  listManage(
    @Query() query: ManageListSchedulesQueryDto,
  ): Promise<PaginatedSchedulesResponseDto> {
    return this.schedulesService.listManage(query);
  }

  @Public()
  @Get(":id")
  @ApiOperation({
    summary: "Get an active schedule slot with availability state",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ScheduleSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid schedule ID" })
  @ApiNotFoundResponse({ description: "Schedule not found" })
  findPublicById(
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ScheduleSummaryDto> {
    return this.schedulesService.findPublicById(id);
  }

  @ApiBearerAuth()
  @RequirePermissions("schedule:manage")
  @Post()
  @ApiOperation({
    summary: "Create a discrete schedule slot under an active ServiceUnit",
  })
  @ApiCreatedResponse({ type: ScheduleSummaryDto })
  @ApiBadRequestResponse({
    description: "Invalid schedule window, capacity, or inactive relation",
  })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing schedule:manage permission" })
  @ApiNotFoundResponse({ description: "Service unit not found" })
  @ApiConflictResponse({
    description: "Schedule overlaps an existing active slot in this unit",
  })
  create(@Body() dto: CreateScheduleDto): Promise<ScheduleSummaryDto> {
    return this.schedulesService.create(dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("schedule:manage")
  @Patch(":id")
  @ApiOperation({
    summary:
      "Update schedule time window or capacity (serviceUnitId and serviceId are immutable)",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ScheduleSummaryDto })
  @ApiBadRequestResponse({
    description: "Invalid ID, time order, or capacity below bookedCount",
  })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing schedule:manage permission" })
  @ApiNotFoundResponse({ description: "Schedule not found" })
  @ApiConflictResponse({
    description:
      "Overlaps an existing active slot, has bookings on time edit, or has an exclusive booking on capacity edit",
  })
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateScheduleDto,
  ): Promise<ScheduleSummaryDto> {
    return this.schedulesService.update(id, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions("schedule:manage")
  @Patch(":id/status")
  @ApiOperation({ summary: "Activate or soft-deactivate a schedule slot" })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: ScheduleSummaryDto })
  @ApiBadRequestResponse({
    description: "Invalid schedule ID, status, or inactive service unit",
  })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  @ApiForbiddenResponse({ description: "Missing schedule:manage permission" })
  @ApiNotFoundResponse({ description: "Schedule not found" })
  @ApiConflictResponse({
    description: "Activating schedule overlaps an existing active slot",
  })
  updateStatus(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateCatalogStatusDto,
  ): Promise<ScheduleSummaryDto> {
    return this.schedulesService.updateStatus(id, dto);
  }
}
