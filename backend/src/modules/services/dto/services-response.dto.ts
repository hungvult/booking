import { ApiProperty } from "@nestjs/swagger";
import { BookingMode } from "@prisma/client";
import { PaginationMetaDto } from "../../../common/dto/pagination.dto";
import type { ScheduleAvailability } from "../../../common/utils/schedule-availability.util";

export class ServiceProviderRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Central Fitness Pavilion" })
  name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "12 Nguyen Hue, District 1, HCMC",
  })
  address!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "+84 28 3821 0100",
  })
  phone!: string | null;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ServiceCategoryRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Fitness & Training" })
  name!: string;

  @ApiProperty({ example: "fitness-training" })
  slug!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ServiceUnitRefDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Court 1" })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ServiceUnitSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  serviceId!: string;

  @ApiProperty({ example: "Court 1" })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: Date;
}

export class ServiceSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  providerId!: string;

  @ApiProperty({ format: "uuid" })
  categoryId!: string;

  @ApiProperty({ example: "Morning Strength & Mobility Session" })
  name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "Coach-led small-group strength circuit.",
  })
  description!: string | null;

  @ApiProperty({ type: "integer", example: 60 })
  durationMinutes!: number;

  @ApiProperty({ type: "integer", example: 150000 })
  price!: number;

  @ApiProperty({ type: "integer", example: 12 })
  capacity!: number;

  @ApiProperty({ enum: BookingMode })
  bookingMode!: BookingMode;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: () => ServiceProviderRefDto })
  provider!: ServiceProviderRefDto;

  @ApiProperty({ type: () => ServiceCategoryRefDto })
  category!: ServiceCategoryRefDto;

  @ApiProperty({ type: () => ServiceUnitSummaryDto, isArray: true })
  serviceUnits!: ServiceUnitSummaryDto[];

  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: Date;
}

export class ServiceUpcomingScheduleDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "uuid" })
  serviceUnitId!: string;

  @ApiProperty({ type: String, format: "date-time" })
  startTime!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  endTime!: Date;

  @ApiProperty({ type: "integer", example: 12 })
  capacity!: number;

  @ApiProperty({ type: "integer", example: 3 })
  bookedCount!: number;

  @ApiProperty({ type: "integer", example: 9 })
  remainingSeats!: number;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ enum: ["OPEN", "FULL", "DISABLED"] })
  availability!: ScheduleAvailability;
}

export class ServiceDetailDto extends ServiceSummaryDto {
  @ApiProperty({ type: () => ServiceUpcomingScheduleDto, isArray: true })
  upcomingSchedules!: ServiceUpcomingScheduleDto[];
}

export class ServiceAvailabilityResponseDto {
  @ApiProperty({ format: "uuid" })
  serviceId!: string;

  @ApiProperty({ type: () => ServiceUnitRefDto, isArray: true })
  serviceUnits!: ServiceUnitRefDto[];

  @ApiProperty({ type: () => ServiceUpcomingScheduleDto, isArray: true })
  slots!: ServiceUpcomingScheduleDto[];
}

export class PaginatedServicesResponseDto {
  @ApiProperty({ type: () => ServiceSummaryDto, isArray: true })
  data!: ServiceSummaryDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
