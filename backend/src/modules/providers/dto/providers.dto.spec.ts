import { ValidationPipe } from "@nestjs/common";
import { CreateProviderDto } from "./create-provider.dto";
import {
  ManageListProvidersQueryDto,
  PublicListProvidersQueryDto,
} from "./list-providers-query.dto";
import { UpdateProviderDto } from "./update-provider.dto";

describe("Providers DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("validates and normalizes CreateProviderDto fields", async () => {
    const parsed = await pipe.transform(
      {
        name: "  Central Fitness Pavilion  ",
        address: "   ",
        phone: "  +84 28 3821 0100 ",
      },
      { type: "body", metatype: CreateProviderDto },
    );

    expect(parsed).toEqual({
      name: "Central Fitness Pavilion",
      address: null,
      phone: "+84 28 3821 0100",
    });

    await expect(
      pipe.transform(
        { name: "Valid", address: 12345 },
        { type: "body", metatype: CreateProviderDto },
      ),
    ).rejects.toThrow();
  });

  it("rejects null name on UpdateProviderDto while allowing explicit null to clear address/phone", async () => {
    const cleared = await pipe.transform(
      { address: null, phone: "" },
      { type: "body", metatype: UpdateProviderDto },
    );
    expect(cleared).toEqual({ address: null, phone: null });

    await expect(
      pipe.transform(
        { name: null },
        { type: "body", metatype: UpdateProviderDto },
      ),
    ).rejects.toThrow();
  });

  it("validates public and manage query filters", async () => {
    const publicQuery = await pipe.transform(
      { search: " central ", page: "1", limit: "15" },
      { type: "query", metatype: PublicListProvidersQueryDto },
    );
    expect(publicQuery).toEqual({ search: "central", page: 1, limit: 15 });

    const manageQuery = await pipe.transform(
      { isActive: "true" },
      { type: "query", metatype: ManageListProvidersQueryDto },
    );
    expect(manageQuery).toEqual({ isActive: true, page: 1, limit: 10 });
  });
});
