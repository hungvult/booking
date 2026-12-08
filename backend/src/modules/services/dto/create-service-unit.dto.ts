import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsString, MaxLength, MinLength } from "class-validator";
import { trimString } from "../../../common/utils/dto.util";

export class CreateServiceUnitDto {
  @ApiProperty({ example: "Court 1", maxLength: 120 })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;
}
