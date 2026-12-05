import { ApiPropertyOptional } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import { Transform } from "class-transformer";
import { IsBoolean, IsEnum, ValidateIf } from "class-validator";
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  MAX_LIMIT,
  MAX_PAGE,
  PaginationQueryDto,
} from "../../../common/dto/pagination.dto";
import { parseQueryBoolean } from "../../../common/utils/dto.util";

export const DEFAULT_USERS_PAGE = DEFAULT_PAGE;
export const DEFAULT_USERS_LIMIT = DEFAULT_LIMIT;
export const MAX_USERS_LIMIT = MAX_LIMIT;
export const MAX_USERS_PAGE = MAX_PAGE;

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Role })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(parseQueryBoolean)
  @IsBoolean()
  isActive?: boolean;
}
