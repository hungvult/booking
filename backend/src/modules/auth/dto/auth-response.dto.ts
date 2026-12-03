import { ApiProperty } from "@nestjs/swagger";
import { Role } from "@prisma/client";
import type { Permission } from "../../../common/auth/rbac.constants";

export class AuthUserDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "customer@booking.local" })
  email!: string;

  @ApiProperty({ example: "Alex Nguyen" })
  fullName!: string;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty({ isArray: true, type: String })
  permissions!: readonly Permission[];
}

export class AuthResponseDto {
  @ApiProperty({ type: () => AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty()
  accessToken!: string;
}

export class RefreshResponseDto {
  @ApiProperty()
  accessToken!: string;
}
