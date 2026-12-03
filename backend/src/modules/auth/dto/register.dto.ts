import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";
import { MaxUtf8Bytes, normalizeEmail, trimString } from "./auth-dto.utils";

export class RegisterDto {
  @ApiProperty({ example: "customer@booking.local", maxLength: 255 })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ minLength: 8, maxLength: 72, format: "password" })
  @IsString()
  @MinLength(8)
  @MaxUtf8Bytes(72)
  password!: string;

  @ApiProperty({ example: "Alex Nguyen", minLength: 2, maxLength: 120 })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;
}
