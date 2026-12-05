import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsString, MaxLength, ValidateIf } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import {
  normalizeOptionalSearch,
  parseQueryBoolean,
} from "../../../common/utils/dto.util";

export class PublicListCategoriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "wellness", maxLength: 120 })
  @Transform(normalizeOptionalSearch)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class ManageListCategoriesQueryDto extends PublicListCategoriesQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @Transform(parseQueryBoolean)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
