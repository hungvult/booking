import { ValidationPipe } from "@nestjs/common";
import { CreateCategoryDto } from "./create-category.dto";
import {
  ManageListCategoriesQueryDto,
  PublicListCategoriesQueryDto,
} from "./list-categories-query.dto";
import { UpdateCategoryDto } from "./update-category.dto";

describe("Categories DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("trims CreateCategoryDto and UpdateCategoryDto names and rejects empty or unknown keys", async () => {
    const created = await pipe.transform(
      { name: "  Fitness & Training  " },
      { type: "body", metatype: CreateCategoryDto },
    );
    expect(created).toEqual({ name: "Fitness & Training" });

    const updated = await pipe.transform(
      { name: "  Spa  " },
      { type: "body", metatype: UpdateCategoryDto },
    );
    expect(updated).toEqual({ name: "Spa" });

    await expect(
      pipe.transform(
        { name: "   " },
        { type: "body", metatype: CreateCategoryDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { name: "Valid", slug: "manual-override" },
        { type: "body", metatype: CreateCategoryDto },
      ),
    ).rejects.toThrow();
  });

  it("normalizes search strings and enforces strict query pagination and isActive filters", async () => {
    const publicQuery = await pipe.transform(
      { search: "   ", page: "2", limit: "20" },
      { type: "query", metatype: PublicListCategoriesQueryDto },
    );
    expect(publicQuery).toEqual({ search: undefined, page: 2, limit: 20 });

    const manageQuery = await pipe.transform(
      { search: " wellness ", isActive: "false" },
      { type: "query", metatype: ManageListCategoriesQueryDto },
    );
    expect(manageQuery).toEqual({
      search: "wellness",
      isActive: false,
      page: 1,
      limit: 10,
    });

    await expect(
      pipe.transform(
        { search: null },
        { type: "query", metatype: PublicListCategoriesQueryDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { isActive: "yes" },
        { type: "query", metatype: ManageListCategoriesQueryDto },
      ),
    ).rejects.toThrow();
  });
});
