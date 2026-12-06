import { ApiProperty } from "@nestjs/swagger";
import { PaginationMetaDto } from "../../../common/dto/pagination.dto";

export class CategoryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Wellness & Spa" })
  name!: string;

  @ApiProperty({ example: "wellness-spa" })
  slug!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: String, format: "date-time" })
  createdAt!: Date;

  @ApiProperty({ type: String, format: "date-time" })
  updatedAt!: Date;
}

export class PaginatedCategoriesResponseDto {
  @ApiProperty({ type: () => CategoryDto, isArray: true })
  data!: CategoryDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta!: PaginationMetaDto;
}
