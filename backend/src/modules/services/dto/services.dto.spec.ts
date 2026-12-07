import { ValidationPipe } from "@nestjs/common";
import { BookingMode } from "@prisma/client";
import { CreateServiceUnitDto } from "./create-service-unit.dto";
import { CreateServiceDto } from "./create-service.dto";
import {
  ManageListServicesQueryDto,
  PublicListServicesQueryDto,
} from "./list-services-query.dto";
import { ServiceAvailabilityQueryDto } from "./service-availability-query.dto";
import { UpdateServiceUnitDto } from "./update-service-unit.dto";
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

  it("validates CreateServiceUnitDto and UpdateServiceUnitDto name bounds", async () => {
    const created = await pipe.transform(
      { name: "  Court 1  " },
      { type: "body", metatype: CreateServiceUnitDto },
    );
    expect(created).toEqual({ name: "Court 1" });

    const updated = await pipe.transform(
      { name: "  Suite A  " },
      { type: "body", metatype: UpdateServiceUnitDto },
    );
    expect(updated).toEqual({ name: "Suite A" });

    for (const invalid of [
      { name: "" },
      { name: "   " },
      { name: "a".repeat(121) },
      { name: 123 },
      { name: "Valid", serviceId: UUID_1 },
    ]) {
      await expect(
        pipe.transform(invalid, {
          type: "body",
          metatype: CreateServiceUnitDto,
        }),
      ).rejects.toThrow();
      await expect(
        pipe.transform(invalid, {
          type: "body",
          metatype: UpdateServiceUnitDto,
        }),
      ).rejects.toThrow();
    }
  });

  it("validates ServiceAvailabilityQueryDto with required explicit-timezone from and to", async () => {
    const valid = await pipe.transform(
      {
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-17T00:00:00+07:00",
      },
      { type: "query", metatype: ServiceAvailabilityQueryDto },
    );
    expect(valid).toEqual({
      from: "2027-01-10T00:00:00.000Z",
      to: "2027-01-17T00:00:00+07:00",
    });

    for (const invalid of [
      {},
      { from: "2027-01-10T00:00:00.000Z" },
      { to: "2027-01-17T00:00:00.000Z" },
      { from: "2027-01-10T00:00:00", to: "2027-01-17T00:00:00Z" },
      {
        from: "2027-01-10T00:00:00Z",
        to: "2027-01-17T00:00:00Z",
        extra: "nope",
      },
    ]) {
      await expect(
        pipe.transform(invalid, {
          type: "query",
          metatype: ServiceAvailabilityQueryDto,
        }),
      ).rejects.toThrow();
    }
  });
});
