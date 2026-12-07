import { ValidationPipe } from "@nestjs/common";
import { BookingStatus } from "@prisma/client";
import {
  BatchBookingResponseDto,
  BookingCategoryRefDto,
  BookingCustomerRefDto,
  BookingProviderRefDto,
  BookingScheduleRefDto,
  BookingServiceRefDto,
  BookingServiceUnitRefDto,
  BookingSummaryDto,
  PaginatedBookingsResponseDto,
} from "./bookings-response.dto";
import {
  CreateBatchBookingDto,
  MAX_BATCH_BOOKING_ITEMS,
} from "./create-batch-booking.dto";
import { CreateBookingDto, MAX_BOOKING_QUANTITY } from "./create-booking.dto";
import {
  ListMyBookingsQueryDto,
  ManageListBookingsQueryDto,
} from "./list-bookings-query.dto";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";
const UUID_4 = "44444444-4444-4444-8444-444444444444";

describe("Bookings DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("validates CreateBookingDto including over-capacity quantities up to INT4 max", async () => {
    const minimal = await pipe.transform(
      { scheduleId: UUID_1, quantity: 2 },
      { type: "body", metatype: CreateBookingDto },
    );
    expect(minimal).toEqual({
      scheduleId: UUID_1,
      quantity: 2,
    });

    const overServiceCapacity = await pipe.transform(
      {
        scheduleId: UUID_1,
        quantity: 100_000,
        isExclusive: true,
      },
      { type: "body", metatype: CreateBookingDto },
    );
    expect(overServiceCapacity).toEqual({
      scheduleId: UUID_1,
      quantity: 100_000,
      isExclusive: true,
    });

    const atInt4Max = await pipe.transform(
      {
        scheduleId: UUID_1,
        quantity: MAX_BOOKING_QUANTITY,
        isExclusive: false,
      },
      { type: "body", metatype: CreateBookingDto },
    );
    expect(atInt4Max).toEqual({
      scheduleId: UUID_1,
      quantity: 2_147_483_647,
      isExclusive: false,
    });

    const invalidPayloads: unknown[] = [
      {},
      { scheduleId: UUID_1 },
      { quantity: 1 },
      { scheduleId: "not-a-uuid", quantity: 1 },
      { scheduleId: UUID_1, quantity: 0 },
      { scheduleId: UUID_1, quantity: -1 },
      { scheduleId: UUID_1, quantity: 1.5 },
      { scheduleId: UUID_1, quantity: "2" },
      { scheduleId: UUID_1, quantity: MAX_BOOKING_QUANTITY + 1 },
      { scheduleId: UUID_1, quantity: 1, isExclusive: "true" },
      { scheduleId: UUID_1, quantity: 1, isExclusive: null },
      { scheduleId: UUID_1, quantity: 1, extra: "forbidden" },
    ];

    for (const payload of invalidPayloads) {
      await expect(
        pipe.transform(payload, { type: "body", metatype: CreateBookingDto }),
      ).rejects.toThrow();
    }
  });

  it("validates ListMyBookingsQueryDto and rejects staff-only filters via forbidNonWhitelisted", async () => {
    const defaults = await pipe.transform(
      {},
      { type: "query", metatype: ListMyBookingsQueryDto },
    );
    expect(defaults).toEqual({ page: 1, limit: 10 });

    const filtered = await pipe.transform(
      {
        status: BookingStatus.CONFIRMED,
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-20T23:59:59+07:00",
        page: "2",
        limit: "25",
      },
      { type: "query", metatype: ListMyBookingsQueryDto },
    );
    expect(filtered).toEqual({
      status: BookingStatus.CONFIRMED,
      from: "2027-01-10T00:00:00.000Z",
      to: "2027-01-20T23:59:59+07:00",
      page: 2,
      limit: 25,
    });

    const rejectedQueries: unknown[] = [
      { customerId: UUID_1 },
      { serviceId: UUID_1 },
      { serviceUnitId: UUID_1 },
      { providerId: UUID_1 },
      { scheduleId: UUID_1 },
      { status: "INVALID" },
      { from: "2027-01-10" },
      { from: "2027-01-10T09:00:00" },
      { to: "" },
      { to: "   " },
    ];

    for (const query of rejectedQueries) {
      await expect(
        pipe.transform(query, {
          type: "query",
          metatype: ListMyBookingsQueryDto,
        }),
      ).rejects.toThrow();
    }
  });

  it("validates ManageListBookingsQueryDto with UUID filters", async () => {
    const valid = await pipe.transform(
      {
        status: BookingStatus.PENDING,
        from: "2027-01-10T00:00:00Z",
        to: "2027-01-11T00:00:00Z",
        customerId: UUID_1,
        serviceId: UUID_2,
        serviceUnitId: UUID_3,
        providerId: UUID_3,
        scheduleId: UUID_4,
        page: "1",
        limit: "50",
      },
      { type: "query", metatype: ManageListBookingsQueryDto },
    );

    expect(valid).toEqual({
      status: BookingStatus.PENDING,
      from: "2027-01-10T00:00:00Z",
      to: "2027-01-11T00:00:00Z",
      customerId: UUID_1,
      serviceId: UUID_2,
      serviceUnitId: UUID_3,
      providerId: UUID_3,
      scheduleId: UUID_4,
      page: 1,
      limit: 50,
    });

    const invalidQueries: unknown[] = [
      { customerId: "bad-uuid" },
      { serviceId: "bad-uuid" },
      { serviceUnitId: "bad-uuid" },
      { providerId: "bad-uuid" },
      { scheduleId: "bad-uuid" },
      { unknownField: "nope" },
    ];

    for (const query of invalidQueries) {
      await expect(
        pipe.transform(query, {
          type: "query",
          metatype: ManageListBookingsQueryDto,
        }),
      ).rejects.toThrow();
    }
  });

  it("validates CreateBatchBookingDto for 1..20 items and rejects empty, >20, or invalid nested items", async () => {
    const single = await pipe.transform(
      { items: [{ scheduleId: UUID_1, quantity: 2 }] },
      { type: "body", metatype: CreateBatchBookingDto },
    );
    expect(single).toEqual({
      items: [{ scheduleId: UUID_1, quantity: 2 }],
    });

    const atMax = await pipe.transform(
      {
        items: Array.from({ length: MAX_BATCH_BOOKING_ITEMS }, () => ({
          scheduleId: UUID_1,
          quantity: 1,
          isExclusive: false,
        })),
      },
      { type: "body", metatype: CreateBatchBookingDto },
    );
    expect(atMax.items).toHaveLength(MAX_BATCH_BOOKING_ITEMS);

    const invalidBatches: unknown[] = [
      {},
      { items: [] },
      { items: "not-an-array" },
      { items: [{ scheduleId: UUID_1, quantity: 1 }], extra: true },
      {
        items: Array.from({ length: MAX_BATCH_BOOKING_ITEMS + 1 }, () => ({
          scheduleId: UUID_1,
          quantity: 1,
        })),
      },
      { items: [{ scheduleId: "bad-uuid", quantity: 1 }] },
      { items: [{ scheduleId: UUID_1, quantity: 0 }] },
      { items: [{ scheduleId: UUID_1, quantity: 1, extra: "bad" }] },
      { items: [null] },
      { items: ["not-an-object"] },
    ];

    for (const payload of invalidBatches) {
      await expect(
        pipe.transform(payload, {
          type: "body",
          metatype: CreateBatchBookingDto,
        }),
      ).rejects.toThrow();
    }
  });

  it("exposes response DTO classes for Swagger serialization", () => {
    expect(new BookingCustomerRefDto()).toBeInstanceOf(BookingCustomerRefDto);
    expect(new BookingProviderRefDto()).toBeInstanceOf(BookingProviderRefDto);
    expect(new BookingCategoryRefDto()).toBeInstanceOf(BookingCategoryRefDto);
    expect(new BookingServiceUnitRefDto()).toBeInstanceOf(
      BookingServiceUnitRefDto,
    );
    expect(new BookingServiceRefDto()).toBeInstanceOf(BookingServiceRefDto);
    expect(new BookingScheduleRefDto()).toBeInstanceOf(BookingScheduleRefDto);
    expect(new BookingSummaryDto()).toBeInstanceOf(BookingSummaryDto);
    expect(new BatchBookingResponseDto()).toBeInstanceOf(
      BatchBookingResponseDto,
    );
    expect(new PaginatedBookingsResponseDto()).toBeInstanceOf(
      PaginatedBookingsResponseDto,
    );

    const totalPriceMeta = Reflect.getMetadata(
      "swagger/apiModelProperties",
      BookingSummaryDto.prototype,
      "totalPrice",
    ) as { type?: string; format?: string } | undefined;
    const cancellationFeeMeta = Reflect.getMetadata(
      "swagger/apiModelProperties",
      BookingSummaryDto.prototype,
      "cancellationFee",
    ) as { type?: string; format?: string } | undefined;
    const batchTotalAmountMeta = Reflect.getMetadata(
      "swagger/apiModelProperties",
      BatchBookingResponseDto.prototype,
      "totalAmount",
    ) as { type?: string; format?: string } | undefined;

    expect(totalPriceMeta).toMatchObject({ type: "integer", format: "int64" });
    expect(cancellationFeeMeta).toMatchObject({
      type: "integer",
      format: "int64",
    });
    expect(batchTotalAmountMeta).toMatchObject({
      type: "integer",
      format: "int64",
    });
  });
});
