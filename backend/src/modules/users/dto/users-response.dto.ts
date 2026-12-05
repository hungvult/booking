import { ApiProperty } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import { PaginationMetaDto } from "../../../common/dto/pagination.dto";

export { PaginationMetaDto };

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

export class PaginatedUsersResponseDto {
  @ApiProperty({ type: () => UserSummaryDto, isArray: true })
  data!: UserSummaryDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
