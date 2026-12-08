import { ApiPropertyOptional } from "@nestjs/swagger";
import { BookingStatus } from "@prisma/client";
import { IsEnum, IsUUID, ValidateIf } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination.dto";
import { IsExplicitTimezoneIso8601 } from "../../../common/utils/dto.util";

export class ListMyBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  from?: string;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsExplicitTimezoneIso8601()
  to?: string;
}

export class ManageListBookingsQueryDto extends ListMyBookingsQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  serviceId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  serviceUnitId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  providerId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  scheduleId?: string;
}
