import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsInt,
  IsISO8601,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import { MAX_SERVICE_CAPACITY } from "../../services/dto/create-service.dto";

export class CreateScheduleDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  serviceId!: string;

  @ApiProperty({
    type: String,
    format: "date-time",
    example: "2027-01-10T09:00:00.000Z",
  })
  @IsISO8601({ strict: true })
  startTime!: string;

  @ApiPropertyOptional({
    type: String,
    format: "date-time",
    example: "2027-01-10T10:00:00.000Z",
    description:
      "Optional explicit slot end timestamp; defaults to startTime + service.durationMinutes",
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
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
