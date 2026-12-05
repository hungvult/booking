import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";
import { trimString } from "../../../common/utils/dto.util";

export class CreateCategoryDto {
  @ApiProperty({ example: "Wellness & Spa", maxLength: 120 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;
}
