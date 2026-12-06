import { ValidationPipe } from "@nestjs/common";
import { BookingStatus } from "@prisma/client";
import { BookingsReportQueryDto } from "./bookings-report-query.dto";
import {
  BookingsReportResponseDto,
  MonthlyBookingsReportItemDto,
  StatusBreakdownItemDto,
} from "./bookings-report-response.dto";

describe("Reports DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("validates BookingsReportQueryDto with optional explicit-timezone ISO-8601 bounds", async () => {
    const empty = await pipe.transform(
      {},
      { type: "query", metatype: BookingsReportQueryDto },
    );
    expect(empty).toEqual({});

    const fromOnly = await pipe.transform(
      { from: "2027-01-01T00:00:00.000Z" },
      { type: "query", metatype: BookingsReportQueryDto },
    );
    expect(fromOnly).toEqual({ from: "2027-01-01T00:00:00.000Z" });

    const toOnly = await pipe.transform(
      { to: "2027-01-31T23:59:59+07:00" },
      { type: "query", metatype: BookingsReportQueryDto },
    );
    expect(toOnly).toEqual({ to: "2027-01-31T23:59:59+07:00" });

    const bounded = await pipe.transform(
      {
        from: "2027-01-01T00:00:00Z",
        to: "2027-02-01T06:59:59.999+07:00",
      },
      { type: "query", metatype: BookingsReportQueryDto },
    );
    expect(bounded).toEqual({
      from: "2027-01-01T00:00:00Z",
      to: "2027-02-01T06:59:59.999+07:00",
    });

    const invalidQueries: unknown[] = [
      { from: "" },
      { from: "   " },
      { to: "" },
      { to: "   " },
      { from: "2027-01-01" },
      { to: "2027-01-31" },
      { from: "2027-01-01T00:00:00" },
      { to: "2027-01-31T23:59:59.000" },
      { from: "not-a-timestamp" },
      { from: 123 },
      { from: null },
      { to: null },
      { status: BookingStatus.CONFIRMED },
      { page: 1 },
      { extra: "forbidden" },
    ];

    for (const query of invalidQueries) {
      await expect(
        pipe.transform(query, {
          type: "query",
          metatype: BookingsReportQueryDto,
        }),
      ).rejects.toThrow();
    }
  });

  it("exposes Swagger metadata with int64 monetary fields on report response DTOs", () => {
    expect(new StatusBreakdownItemDto()).toBeInstanceOf(StatusBreakdownItemDto);
    expect(new MonthlyBookingsReportItemDto()).toBeInstanceOf(
      MonthlyBookingsReportItemDto,
    );
    expect(new BookingsReportResponseDto()).toBeInstanceOf(
      BookingsReportResponseDto,
    );

    const getPropMeta = (proto: object, prop: string) =>
      Reflect.getMetadata("swagger/apiModelProperties", proto, prop) as
        Record<string, unknown> | undefined;

    expect(
      getPropMeta(StatusBreakdownItemDto.prototype, "status"),
    ).toMatchObject({
      enum: Object.values(BookingStatus),
    });
    expect(
      getPropMeta(StatusBreakdownItemDto.prototype, "count"),
    ).toMatchObject({
      type: "integer",
    });
    for (const field of [
      "grossAmount",
      "cancellationFees",
      "realizedRevenue",
    ]) {
      expect(
        getPropMeta(StatusBreakdownItemDto.prototype, field),
      ).toMatchObject({
        type: "integer",
        format: "int64",
      });
      expect(
        getPropMeta(MonthlyBookingsReportItemDto.prototype, field),
      ).toMatchObject({
        type: "integer",
        format: "int64",
      });
      expect(
        getPropMeta(BookingsReportResponseDto.prototype, field),
      ).toMatchObject({
        type: "integer",
        format: "int64",
      });
    }

    for (const countField of [
      "totalBookings",
      "pendingCount",
      "confirmedCount",
      "rejectedCount",
      "cancelledCount",
      "completedCount",
    ]) {
      expect(
        getPropMeta(MonthlyBookingsReportItemDto.prototype, countField),
      ).toMatchObject({
        type: "integer",
      });
    }

    expect(
      getPropMeta(BookingsReportResponseDto.prototype, "totalBookings"),
    ).toMatchObject({
      type: "integer",
    });
    expect(
      getPropMeta(BookingsReportResponseDto.prototype, "byStatus"),
    ).toMatchObject({
      isArray: true,
    });
    expect(
      getPropMeta(BookingsReportResponseDto.prototype, "byMonth"),
    ).toMatchObject({
      isArray: true,
    });
  });
});
