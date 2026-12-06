import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { BookingMode } from "@prisma/client";
import { Transform } from "class-transformer";
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";
import {
  trimOptionalNullableString,
  trimString,
} from "../../../common/utils/dto.util";

export const MAX_SERVICE_DURATION_MINUTES = 10_080;
export const MAX_SERVICE_PRICE_VND = 1_000_000_000;
export const MAX_SERVICE_CAPACITY = 10_000;

export class CreateServiceDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  providerId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({
    example: "Morning Strength & Mobility Session",
    maxLength: 160,
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: "Coach-led small-group barbell and kettlebell circuit.",
    maxLength: 2000,
  })
  @Transform(trimOptionalNullableString)
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({ type: "integer", minimum: 1, example: 60 })
  @IsInt()
  @Min(1)
  @Max(MAX_SERVICE_DURATION_MINUTES)
  durationMinutes!: number;

  @ApiProperty({ type: "integer", minimum: 0, example: 150000 })
  @IsInt()
  @Min(0)
  @Max(MAX_SERVICE_PRICE_VND)
  price!: number;

  @ApiProperty({ type: "integer", minimum: 1, example: 12 })
  @IsInt()
  @Min(1)
  @Max(MAX_SERVICE_CAPACITY)
  capacity!: number;

  @ApiProperty({ enum: BookingMode, example: BookingMode.SHARED_ONLY })
  @IsEnum(BookingMode)
  bookingMode!: BookingMode;
}
