import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from "class-validator";

export const MAX_BOOKING_QUANTITY = 2_147_483_647;

export class CreateBookingDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  scheduleId!: string;

  @ApiProperty({
    type: "integer",
    minimum: 1,
    maximum: MAX_BOOKING_QUANTITY,
    example: 2,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_BOOKING_QUANTITY)
  quantity!: number;

  @ApiPropertyOptional({ type: Boolean, example: false })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  isExclusive?: boolean;
}
