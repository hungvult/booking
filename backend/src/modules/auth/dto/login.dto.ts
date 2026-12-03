import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty, IsString, MaxLength } from "class-validator";
import { MaxUtf8Bytes, normalizeEmail } from "./auth-dto.utils";

export class LoginDto {
  @ApiProperty({ example: "customer@booking.local", maxLength: 255 })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ maxLength: 72, format: "password" })
  @IsString()
  @IsNotEmpty()
  @MaxUtf8Bytes(72)
  password!: string;
}
