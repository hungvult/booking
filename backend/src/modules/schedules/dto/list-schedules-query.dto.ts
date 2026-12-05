import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsISO8601, IsUUID, ValidateIf } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import {
  normalizeOptionalSearch,
  parseQueryBoolean,
} from "../../../common/utils/dto.util";

export class PublicListSchedulesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  serviceId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  providerId?: string;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @Transform(normalizeOptionalSearch)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @Transform(normalizeOptionalSearch)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  to?: string;
}

export class ManageListSchedulesQueryDto extends PublicListSchedulesQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @Transform(parseQueryBoolean)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
