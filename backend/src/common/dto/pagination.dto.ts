import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsInt, Max, Min } from "class-validator";
import { parseQueryInteger } from "../utils/dto.util";

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;
// Bounding page keeps `(page - 1) * limit` safely within PostgreSQL INT4 (`2_147_483_647`).
export const MAX_PAGE = 1_000_000;

export class PaginationMetaDto {
  @ApiProperty({ type: "integer", example: 1 })
  total!: number;

  @ApiProperty({ type: "integer", example: 1 })
  page!: number;

  @ApiProperty({ type: "integer", example: 10 })
  limit!: number;

  @ApiProperty({ type: "integer", example: 1 })
  totalPages!: number;
}

export class PaginationQueryDto {
  @ApiPropertyOptional({
    type: "integer",
    default: DEFAULT_PAGE,
    minimum: 1,
    maximum: MAX_PAGE,
  })
  @Transform(parseQueryInteger(DEFAULT_PAGE))
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page: number = DEFAULT_PAGE;

  @ApiPropertyOptional({
    type: "integer",
    default: DEFAULT_LIMIT,
    minimum: 1,
    maximum: MAX_LIMIT,
  })
  @Transform(parseQueryInteger(DEFAULT_LIMIT))
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit: number = DEFAULT_LIMIT;
}

export function buildPaginationMeta(
  total: number,
  page: number,
  limit: number,
): PaginationMetaDto {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
