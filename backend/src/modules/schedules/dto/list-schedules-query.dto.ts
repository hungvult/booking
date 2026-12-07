import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsUUID, ValidateIf } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import {
  IsExplicitTimezoneIso8601,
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
  serviceUnitId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  providerId?: string;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  from?: string;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  to?: string;
}

export class ManageListSchedulesQueryDto extends PublicListSchedulesQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @Transform(parseQueryBoolean)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
