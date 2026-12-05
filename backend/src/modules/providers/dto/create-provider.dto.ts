import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from "class-validator";
import {
  trimOptionalNullableString,
  trimString,
} from "../../../common/utils/dto.util";

export class CreateProviderDto {
  @ApiProperty({ example: "Central Fitness Pavilion", maxLength: 160 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: "12 Nguyen Hue, District 1, HCMC",
    maxLength: 255,
  })
  @Transform(trimOptionalNullableString)
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: "+84 28 3821 0100",
    maxLength: 40,
  })
  @Transform(trimOptionalNullableString)
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;
}
