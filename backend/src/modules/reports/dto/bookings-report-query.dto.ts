import { ApiPropertyOptional } from "@nestjs/swagger";
import { ValidateIf } from "class-validator";
import { IsExplicitTimezoneIso8601 } from "../../../common/utils/dto.util";

export class BookingsReportQueryDto {
  @ApiPropertyOptional({ type: String, format: "date-time" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  from?: string;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  to?: string;
}
