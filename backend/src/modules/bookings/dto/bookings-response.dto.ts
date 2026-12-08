import { ApiProperty } from "@nestjs/swagger";
import { BookingMode, BookingStatus } from "@prisma/client";
import { PaginationMetaDto } from "../../../common/dto/pagination.dto";

export class BookingCustomerRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "customer@booking.local" })
  email!: string;

  @ApiProperty({ example: "Nguyen Van A" })
  fullName!: string;
}

export class BookingProviderRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Central Fitness Pavilion" })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class BookingCategoryRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Fitness & Training" })
  name!: string;

  @ApiProperty({ example: "fitness-training" })
  slug!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class BookingServiceUnitRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Default" })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class BookingServiceRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Morning Strength & Mobility Session" })
  name!: string;

  @ApiProperty({ type: "integer", example: 60 })
  durationMinutes!: number;

  @ApiProperty({ type: "integer", example: 150000 })
  price!: number;

  @ApiProperty({ enum: BookingMode })
  bookingMode!: BookingMode;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: () => BookingProviderRefDto })
  provider!: BookingProviderRefDto;

  @ApiProperty({ type: () => BookingCategoryRefDto })
  category!: BookingCategoryRefDto;
}

export class BookingScheduleRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  serviceUnitId!: string;

  @ApiProperty({ format: "uuid" })
  serviceId!: string;

  @ApiProperty({ type: String, format: "date-time" })
  startTime!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  endTime!: Date;

  @ApiProperty({ type: "integer", example: 12 })
  capacity!: number;

  @ApiProperty({ type: "integer", example: 2 })
  bookedCount!: number;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: () => BookingServiceUnitRefDto })
  serviceUnit!: BookingServiceUnitRefDto;

  @ApiProperty({ type: () => BookingServiceRefDto })
  service!: BookingServiceRefDto;
}

export class BookingSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  customerId!: string;

  @ApiProperty({ format: "uuid" })
  scheduleId!: string;

  @ApiProperty({ type: String, format: "uuid", nullable: true })
  processedById!: string | null;

  @ApiProperty({ type: String, format: "uuid", nullable: true })
  cancelledById!: string | null;

  @ApiProperty({ type: "integer", example: 2 })
  quantity!: number;

  @ApiProperty({ example: false })
  isExclusive!: boolean;

  @ApiProperty({ type: "integer", example: 2 })
  reservedSeats!: number;

  @ApiProperty({ enum: BookingStatus })
  status!: BookingStatus;

  @ApiProperty({ type: "integer", example: 150000 })
  unitPrice!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 300000 })
  totalPrice!: number;

  @ApiProperty({ type: "integer", format: "int64", example: 0 })
  cancellationFee!: number;

  @ApiProperty({ type: String, format: "date-time" })
  bookedAt!: Date;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  cancelledAt!: Date | null;

  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: Date;

  @ApiProperty({ type: () => BookingCustomerRefDto })
  customer!: BookingCustomerRefDto;

  @ApiProperty({ type: () => BookingScheduleRefDto })
  schedule!: BookingScheduleRefDto;
}

export class BatchBookingResponseDto {
  @ApiProperty({ type: () => BookingSummaryDto, isArray: true })
  bookings!: BookingSummaryDto[];

  @ApiProperty({ type: "integer", format: "int64", example: 450000 })
  totalAmount!: number;
}

export class PaginatedBookingsResponseDto {
  @ApiProperty({ type: () => BookingSummaryDto, isArray: true })
  data!: BookingSummaryDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
