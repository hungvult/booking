import { Controller, Get, Query } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { RequirePermissions } from "../../common/auth/auth.decorators";
import { BookingsReportQueryDto } from "./dto/bookings-report-query.dto";
import { BookingsReportResponseDto } from "./dto/bookings-report-response.dto";
import { ReportsService } from "./reports.service";

@ApiTags("Reports")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
@ApiForbiddenResponse({ description: "Missing report:read permission" })
@RequirePermissions("report:read")
@Controller("reports")
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get("bookings")
  @ApiOperation({
    summary:
      "Get operational bookings report grouped by status and UTC calendar month",
  })
  @ApiOkResponse({ type: BookingsReportResponseDto })
  @ApiBadRequestResponse({
    description: "Invalid query or time range parameters",
  })
  getBookingsReport(
    @Query() query: BookingsReportQueryDto,
  ): Promise<BookingsReportResponseDto> {
    return this.reportsService.getBookingsReport(query);
  }
}
