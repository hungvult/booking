import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsString, MaxLength, ValidateIf } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import {
  normalizeOptionalSearch,
  parseQueryBoolean,
} from "../../../common/utils/dto.util";

export class PublicListProvidersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "fitness", maxLength: 160 })
  @Transform(normalizeOptionalSearch)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(160)
  search?: string;
}

export class ManageListProvidersQueryDto extends PublicListProvidersQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @Transform(parseQueryBoolean)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
