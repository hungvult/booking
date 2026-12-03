import { ApiProperty } from "@nestjs/swagger";
import { Role } from "@prisma/client";

export class UserAccountDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "admin@booking.local" })
  email!: string;

  @ApiProperty({ example: "System Admin" })
  fullName!: string;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class UserSummaryDto extends UserAccountDto {
  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: Date;
}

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

export class PaginatedUsersResponseDto {
  @ApiProperty({ type: () => UserSummaryDto, isArray: true })
  data!: UserSummaryDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
