import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PaginationMetaDto } from "../../../common/dto/pagination.dto";

export class ProviderDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Central Fitness Pavilion" })
  name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "12 Nguyen Hue, District 1, HCMC",
  })
  address!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "+84 28 3821 0100",
  })
  phone!: string | null;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiPropertyOptional({ type: String, format: "date-time" })
  updatedAt!: Date;
}

export class PaginatedProvidersResponseDto {
  @ApiProperty({ type: () => ProviderDto, isArray: true })
  data!: ProviderDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
