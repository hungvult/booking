import { ApiPropertyOptional } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
  IsInt,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import { parseQueryBoolean, parseQueryInteger } from "./users-dto.utils";

export const DEFAULT_USERS_PAGE = 1;
export const DEFAULT_USERS_LIMIT = 10;
export const MAX_USERS_LIMIT = 50;
// Bounding page keeps `(page - 1) * limit` safely within PostgreSQL INT4 (`2_147_483_647`).
export const MAX_USERS_PAGE = 1_000_000;

export class ListUsersQueryDto {
  @ApiPropertyOptional({ enum: Role })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(parseQueryBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    type: "integer",
    default: DEFAULT_USERS_PAGE,
    minimum: 1,
    maximum: MAX_USERS_PAGE,
  })
  @Transform(parseQueryInteger(DEFAULT_USERS_PAGE))
  @IsInt()
  @Min(1)
  @Max(MAX_USERS_PAGE)
  page: number = DEFAULT_USERS_PAGE;

  @ApiPropertyOptional({
    type: "integer",
    default: DEFAULT_USERS_LIMIT,
    minimum: 1,
    maximum: MAX_USERS_LIMIT,
  })
  @Transform(parseQueryInteger(DEFAULT_USERS_LIMIT))
  @IsInt()
  @Min(1)
  @Max(MAX_USERS_LIMIT)
  limit: number = DEFAULT_USERS_LIMIT;
}
