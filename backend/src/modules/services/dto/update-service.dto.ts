import { ApiPropertyOptional } from "@nestjs/swagger";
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
import {
  MAX_SERVICE_CAPACITY,
  MAX_SERVICE_DURATION_MINUTES,
  MAX_SERVICE_PRICE_VND,
} from "./create-service.dto";

/** Payload for updating mutable service attributes; `providerId` is intentionally excluded as immutable. */
export class UpdateServiceDto {
  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    example: "Evening Strength & Mobility Session",
    maxLength: 160,
  })
  @Transform(trimString)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 2000,
  })
  @Transform(trimOptionalNullableString)
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ type: "integer", minimum: 1, example: 60 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_SERVICE_DURATION_MINUTES)
  durationMinutes?: number;

  @ApiPropertyOptional({ type: "integer", minimum: 0, example: 180000 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_SERVICE_PRICE_VND)
  price?: number;

  @ApiPropertyOptional({ type: "integer", minimum: 1, example: 10 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_SERVICE_CAPACITY)
  capacity?: number;

  @ApiPropertyOptional({ enum: BookingMode })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(BookingMode)
  bookingMode?: BookingMode;
}
