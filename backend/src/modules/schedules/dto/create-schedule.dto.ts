import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsUUID, Max, Min, ValidateIf } from "class-validator";
import { IsExplicitTimezoneIso8601 } from "../../../common/utils/dto.util";
import { MAX_SERVICE_CAPACITY } from "../../services/dto/create-service.dto";

export class CreateScheduleDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  serviceUnitId!: string;

  @ApiProperty({
    type: String,
    format: "date-time",
    example: "2027-01-10T09:00:00.000Z",
  })
  @IsExplicitTimezoneIso8601()
  startTime!: string;

  @ApiPropertyOptional({
    type: String,
    format: "date-time",
    example: "2027-01-10T10:00:00.000Z",
    description:
      "Optional explicit slot end timestamp; defaults to startTime + service.durationMinutes",
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  endTime?: string;

  @ApiPropertyOptional({
    type: "integer",
    minimum: 1,
    example: 12,
    description: "Optional slot capacity; defaults to service.capacity",
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_SERVICE_CAPACITY)
  capacity?: number;
}
