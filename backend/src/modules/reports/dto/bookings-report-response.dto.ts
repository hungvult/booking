import { ApiProperty } from "@nestjs/swagger";
import { BookingStatus } from "@prisma/client";

export class StatusBreakdownItemDto {
  @ApiProperty({ enum: BookingStatus })
  status!: BookingStatus;

  @ApiProperty({ type: "integer", example: 5 })
  count!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 750000 })
  grossAmount!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 0 })
  cancellationFees!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 750000 })
  realizedRevenue!: number;
}

export class MonthlyBookingsReportItemDto {
  @ApiProperty({ example: "2027-01" })
  month!: string;

  @ApiProperty({ type: "integer", example: 5 })
  totalBookings!: number;

  @ApiProperty({ type: "integer", example: 1 })
  pendingCount!: number;

  @ApiProperty({ type: "integer", example: 2 })
  confirmedCount!: number;

  @ApiProperty({ type: "integer", example: 0 })
  rejectedCount!: number;

  @ApiProperty({ type: "integer", example: 1 })
  cancelledCount!: number;

  @ApiProperty({ type: "integer", example: 1 })
  completedCount!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 750000 })
  grossAmount!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 75000 })
  cancellationFees!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 525000 })
  realizedRevenue!: number;
}

export class BookingsReportResponseDto {
  @ApiProperty({ type: "integer", example: 5 })
  totalBookings!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 750000 })
  grossAmount!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 75000 })
  cancellationFees!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 525000 })
  realizedRevenue!: number;

  @ApiProperty({ type: () => StatusBreakdownItemDto, isArray: true })
  byStatus!: StatusBreakdownItemDto[];

  @ApiProperty({ type: () => MonthlyBookingsReportItemDto, isArray: true })
  byMonth!: MonthlyBookingsReportItemDto[];
}
