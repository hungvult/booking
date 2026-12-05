import { ValidationPipe } from "@nestjs/common";
import { BookingMode } from "@prisma/client";
import { CreateServiceDto } from "./create-service.dto";
import {
  ManageListServicesQueryDto,
  PublicListServicesQueryDto,
} from "./list-services-query.dto";
import { UpdateServiceDto } from "./update-service.dto";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("Services DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("validates CreateServiceDto bounds and bookingMode enum", async () => {
    const valid = await pipe.transform(
      {
        providerId: UUID_1,
        categoryId: UUID_2,
        name: "  Morning Strength  ",
        description: "   ",
        durationMinutes: 60,
        price: 150000,
        capacity: 12,
        bookingMode: BookingMode.SHARED_ONLY,
      },
      { type: "body", metatype: CreateServiceDto },
    );

    expect(valid).toEqual({
      providerId: UUID_1,
      categoryId: UUID_2,
      name: "Morning Strength",
      description: null,
      durationMinutes: 60,
      price: 150000,
      capacity: 12,
      bookingMode: BookingMode.SHARED_ONLY,
    });

    await expect(
      pipe.transform(
        {
          providerId: UUID_1,
          categoryId: UUID_2,
          name: "Bad",
          durationMinutes: 0,
          price: -1,
          capacity: 0,
          bookingMode: "INVALID",
        },
        { type: "body", metatype: CreateServiceDto },
      ),
    ).rejects.toThrow();
  });

  it("rejects immutable providerId and null required fields on UpdateServiceDto", async () => {
    const valid = await pipe.transform(
      {
        categoryId: UUID_2,
        price: 200000,
        bookingMode: BookingMode.BOTH,
      },
      { type: "body", metatype: UpdateServiceDto },
    );
    expect(valid).toEqual({
      categoryId: UUID_2,
      price: 200000,
      bookingMode: BookingMode.BOTH,
    });

    await expect(
      pipe.transform(
        { providerId: UUID_1 },
        { type: "body", metatype: UpdateServiceDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { name: null },
        { type: "body", metatype: UpdateServiceDto },
      ),
    ).rejects.toThrow();
  });

  it("parses public and manage list query filters strictly", async () => {
    const publicQuery = await pipe.transform(
      {
        search: " spa ",
        categorySlug: " wellness-spa ",
        bookingMode: BookingMode.BOTH,
        minPrice: "100000",
        maxPrice: "500000",
      },
      { type: "query", metatype: PublicListServicesQueryDto },
    );
    expect(publicQuery).toEqual({
      search: "spa",
      categorySlug: "wellness-spa",
      bookingMode: BookingMode.BOTH,
      minPrice: 100000,
      maxPrice: 500000,
      page: 1,
      limit: 10,
    });

    const manageQuery = await pipe.transform(
      { isActive: "false", providerId: UUID_1 },
      { type: "query", metatype: ManageListServicesQueryDto },
    );
    expect(manageQuery).toEqual({
      isActive: false,
      providerId: UUID_1,
      page: 1,
      limit: 10,
    });

    await expect(
      pipe.transform(
        { minPrice: "abc" },
        { type: "query", metatype: PublicListServicesQueryDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { minPrice: "" },
        { type: "query", metatype: PublicListServicesQueryDto },
      ),
    ).rejects.toThrow();
  });
});
