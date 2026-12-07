import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UnauthorizedException,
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
import {
  CurrentUser,
  RequirePermissions,
} from "../../common/auth/auth.decorators";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { BookingsService } from "./bookings.service";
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

@ApiTags("Bookings")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
@Controller("bookings")
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @RequirePermissions("booking:create")
  @ApiOperation({
    summary: "Create a booking for an upcoming active schedule slot",
  })
  @ApiCreatedResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({
    description:
      "Invalid payload, inactive target, past schedule, or disallowed booking mode",
  })
  @ApiForbiddenResponse({ description: "Missing booking:create permission" })
  @ApiNotFoundResponse({ description: "Schedule not found" })
  @ApiConflictResponse({
    description:
      "Insufficient capacity or non-empty slot for exclusive booking",
  })
  create(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: CreateBookingDto,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.create(this.requireUserId(user), dto);
  }

  @Post("batch")
  @RequirePermissions("booking:create")
  @ApiOperation({
    summary:
      "Atomically create multiple bookings across distinct active schedule slots",
  })
  @ApiCreatedResponse({ type: BatchBookingResponseDto })
  @ApiBadRequestResponse({
    description:
      "Invalid payload, duplicate scheduleId, inactive target, past schedule, or disallowed booking mode",
  })
  @ApiForbiddenResponse({ description: "Missing booking:create permission" })
  @ApiNotFoundResponse({ description: "Schedule not found" })
  @ApiConflictResponse({
    description:
      "Insufficient capacity or non-empty slot for exclusive booking",
  })
  createBatch(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: CreateBatchBookingDto,
  ): Promise<BatchBookingResponseDto> {
    return this.bookingsService.createBatch(this.requireUserId(user), dto);
  }

  @Get()
  @RequirePermissions("booking:read_all")
  @ApiOperation({
    summary:
      "List all bookings with status, customer, provider, service, schedule, and date-range filters",
  })
  @ApiOkResponse({ type: PaginatedBookingsResponseDto })
  @ApiBadRequestResponse({
    description: "Invalid filter or time range parameters",
  })
  @ApiForbiddenResponse({ description: "Missing booking:read_all permission" })
  listManage(
    @Query() query: ManageListBookingsQueryDto,
  ): Promise<PaginatedBookingsResponseDto> {
    return this.bookingsService.listManage(query);
  }

  @Get("me")
  @RequirePermissions("booking:read_own")
  @ApiOperation({
    summary:
      "List current customer's bookings with status and date-range filters",
  })
  @ApiOkResponse({ type: PaginatedBookingsResponseDto })
  @ApiBadRequestResponse({
    description: "Invalid filter or time range parameters",
  })
  @ApiForbiddenResponse({ description: "Missing booking:read_own permission" })
  listMine(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query() query: ListMyBookingsQueryDto,
  ): Promise<PaginatedBookingsResponseDto> {
    return this.bookingsService.listMine(this.requireUserId(user), query);
  }

  @Get("me/:id")
  @RequirePermissions("booking:read_own")
  @ApiOperation({
    summary: "Get details of a booking owned by the current customer",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid booking ID" })
  @ApiForbiddenResponse({ description: "Missing booking:read_own permission" })
  @ApiNotFoundResponse({ description: "Booking not found" })
  findMineById(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.findMineById(this.requireUserId(user), id);
  }

  @Patch("me/:id/cancel")
  @RequirePermissions("booking:cancel_own")
  @ApiOperation({
    summary:
      "Cancel a PENDING or CONFIRMED booking owned by the current customer",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({
    description: "Invalid booking ID or cancellation at/after startTime",
  })
  @ApiForbiddenResponse({
    description: "Missing booking:cancel_own permission",
  })
  @ApiNotFoundResponse({ description: "Booking not found" })
  @ApiConflictResponse({
    description: "Booking cannot be cancelled from its current status",
  })
  cancelMine(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.cancelMine(this.requireUserId(user), id);
  }

  @Get(":id")
  @RequirePermissions("booking:read_all")
  @ApiOperation({
    summary: "Get details of any booking for staff/admin queue management",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid booking ID" })
  @ApiForbiddenResponse({ description: "Missing booking:read_all permission" })
  @ApiNotFoundResponse({ description: "Booking not found" })
  findManageById(
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.findManageById(id);
  }

  @Patch(":id/confirm")
  @RequirePermissions("booking:process")
  @ApiOperation({
    summary: "Confirm a PENDING booking as staff/admin",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid booking ID" })
  @ApiForbiddenResponse({ description: "Missing booking:process permission" })
  @ApiNotFoundResponse({ description: "Booking not found" })
  @ApiConflictResponse({
    description: "Booking cannot be confirmed from its current status",
  })
  confirmByStaff(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.confirmByStaff(id, this.requireUserId(user));
  }

  @Patch(":id/reject")
  @RequirePermissions("booking:process")
  @ApiOperation({
    summary: "Reject a PENDING booking as staff/admin and release seats",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid booking ID" })
  @ApiForbiddenResponse({ description: "Missing booking:process permission" })
  @ApiNotFoundResponse({ description: "Booking not found" })
  @ApiConflictResponse({
    description: "Booking cannot be rejected from its current status",
  })
  rejectByStaff(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.rejectByStaff(id, this.requireUserId(user));
  }

  @Patch(":id/complete")
  @RequirePermissions("booking:process")
  @ApiOperation({
    summary: "Mark a CONFIRMED booking as COMPLETED as staff/admin",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid booking ID" })
  @ApiForbiddenResponse({ description: "Missing booking:process permission" })
  @ApiNotFoundResponse({ description: "Booking not found" })
  @ApiConflictResponse({
    description: "Booking cannot be completed from its current status",
  })
  completeByStaff(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.completeByStaff(id, this.requireUserId(user));
  }

  @Patch(":id/cancel")
  @RequirePermissions("booking:process")
  @ApiOperation({
    summary:
      "Cancel a PENDING or CONFIRMED booking as staff/admin with 0% fee and release seats",
  })
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ type: BookingSummaryDto })
  @ApiBadRequestResponse({ description: "Invalid booking ID" })
  @ApiForbiddenResponse({ description: "Missing booking:process permission" })
  @ApiNotFoundResponse({ description: "Booking not found" })
  @ApiConflictResponse({
    description: "Booking cannot be cancelled from its current status",
  })
  cancelByStaff(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<BookingSummaryDto> {
    return this.bookingsService.cancelByStaff(id, this.requireUserId(user));
  }

  private requireUserId(user: AuthenticatedUser | undefined): string {
    if (!user) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Authentication required",
      });
    }
    return user.id;
  }
}
