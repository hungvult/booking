import { ApiProperty } from "@nestjs/swagger";
import { IsExplicitTimezoneIso8601 } from "../../../common/utils/dto.util";

export class ServiceAvailabilityQueryDto {
  @ApiProperty({
    type: String,
    format: "date-time",
    example: "2027-01-10T00:00:00.000Z",
  })
  @IsExplicitTimezoneIso8601()
  from!: string;

  @ApiProperty({
    type: String,
    format: "date-time",
    example: "2027-01-17T00:00:00.000Z",
  })
  @IsExplicitTimezoneIso8601()
  to!: string;
}
