import { ApiProperty } from "@nestjs/swagger";
import { BookingMode } from "@prisma/client";
import { PaginationMetaDto } from "../../../common/dto/pagination.dto";
import type { ScheduleAvailability } from "../../../common/utils/schedule-availability.util";

export class ScheduleProviderRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Central Fitness Pavilion" })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ScheduleCategoryRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Fitness & Training" })
  name!: string;

  @ApiProperty({ example: "fitness-training" })
  slug!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ScheduleServiceRefDto {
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

  @ApiProperty({ type: () => ScheduleProviderRefDto })
  provider!: ScheduleProviderRefDto;

  @ApiProperty({ type: () => ScheduleCategoryRefDto })
  category!: ScheduleCategoryRefDto;
}

export class ScheduleServiceUnitRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Default" })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ScheduleSummaryDto {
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

  @ApiProperty({ type: "integer", example: 0 })
  bookedCount!: number;

  @ApiProperty({ type: "integer", example: 12 })
  remainingSeats!: number;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ enum: ["OPEN", "FULL", "DISABLED"] })
  availability!: ScheduleAvailability;

  @ApiProperty({ type: () => ScheduleServiceUnitRefDto })
  serviceUnit!: ScheduleServiceUnitRefDto;

  @ApiProperty({ type: () => ScheduleServiceRefDto })
  service!: ScheduleServiceRefDto;

  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: Date;
}

export class PaginatedSchedulesResponseDto {
  @ApiProperty({ type: () => ScheduleSummaryDto, isArray: true })
  data!: ScheduleSummaryDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
