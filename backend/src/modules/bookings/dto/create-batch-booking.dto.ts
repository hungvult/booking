import { ApiProperty } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  ValidateNested,
} from "class-validator";
import { CreateBookingDto } from "./create-booking.dto";

export const MAX_BATCH_BOOKING_ITEMS = 20;

export class CreateBatchBookingDto {
  @ApiProperty({
    type: () => CreateBookingDto,
    isArray: true,
    minItems: 1,
    maxItems: MAX_BATCH_BOOKING_ITEMS,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BATCH_BOOKING_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => CreateBookingDto)
  items!: CreateBookingDto[];
}
