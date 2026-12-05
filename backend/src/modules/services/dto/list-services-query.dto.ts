import { ApiPropertyOptional } from "@nestjs/swagger";
import { BookingMode } from "@prisma/client";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import {
  normalizeOptionalSearch,
  parseOptionalQueryInteger,
  parseQueryBoolean,
} from "../../../common/utils/dto.util";
import { MAX_SERVICE_PRICE_VND } from "./create-service.dto";

export class PublicListServicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "pilates", maxLength: 160 })
  @Transform(normalizeOptionalSearch)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(160)
  search?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ example: "fitness-training", maxLength: 140 })
  @Transform(normalizeOptionalSearch)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(140)
  categorySlug?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  providerId?: string;

  @ApiPropertyOptional({ enum: BookingMode })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(BookingMode)
  bookingMode?: BookingMode;

  @ApiPropertyOptional({
    type: "integer",
    minimum: 0,
    maximum: MAX_SERVICE_PRICE_VND,
  })
  @Transform(parseOptionalQueryInteger)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_SERVICE_PRICE_VND)
  minPrice?: number;

  @ApiPropertyOptional({
    type: "integer",
    minimum: 0,
    maximum: MAX_SERVICE_PRICE_VND,
  })
  @Transform(parseOptionalQueryInteger)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_SERVICE_PRICE_VND)
  maxPrice?: number;
}

export class ManageListServicesQueryDto extends PublicListServicesQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @Transform(parseQueryBoolean)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
