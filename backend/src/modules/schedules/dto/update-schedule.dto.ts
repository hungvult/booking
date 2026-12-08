import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, Max, Min, ValidateIf } from "class-validator";
import { IsExplicitTimezoneIso8601 } from "../../../common/utils/dto.util";
import { MAX_SERVICE_CAPACITY } from "../../services/dto/create-service.dto";

/** Payload for mutable schedule fields; `serviceUnitId` and `serviceId` are excluded as immutable ownership. */
export class UpdateScheduleDto {
  @ApiPropertyOptional({
    type: String,
    format: "date-time",
    example: "2027-01-10T10:00:00.000Z",
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  startTime?: string;

  @ApiPropertyOptional({
    type: String,
    format: "date-time",
    example: "2027-01-10T11:00:00.000Z",
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  endTime?: string;

  @ApiPropertyOptional({ type: "integer", minimum: 1, example: 8 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_SERVICE_CAPACITY)
  capacity?: number;
}
