import { jest } from "@jest/globals";
import {
  BadRequestException,
  HttpException,
  InternalServerErrorException,
} from "@nestjs/common";
import { BookingStatus } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { ReportsService } from "./reports.service";

interface MockReportsPrisma {
  $queryRaw: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
}

function createMockPrisma(): MockReportsPrisma {
  return {
    $queryRaw: jest.fn(async () => []),
  };
}

async function expectHttpErrorCode(
  promise: Promise<unknown>,
  ErrorClass: new (...args: never[]) => HttpException,
  expectedCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(ErrorClass);
  if (caught instanceof HttpException) {
    const response = caught.getResponse();
    expect(typeof response === "object" && response !== null).toBe(true);
    expect((response as { code?: unknown }).code).toBe(expectedCode);
  }
}

describe("ReportsService", () => {
  let mockPrisma: MockReportsPrisma;
  let service: ReportsService;

  beforeEach(() => {
    mockPrisma = createMockPrisma();
    service = new ReportsService(mockPrisma as unknown as PrismaService);
  });

  it("returns zero-filled status breakdown in deterministic order and empty byMonth when no bookings match", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([]);

    const report = await service.getBookingsReport({});

    expect(report).toEqual({
      totalBookings: 0,
      grossAmount: 0,
      cancellationFees: 0,
      realizedRevenue: 0,
      byStatus: [
        {
          status: BookingStatus.PENDING,
          count: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          status: BookingStatus.CONFIRMED,
          count: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          status: BookingStatus.REJECTED,
          count: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          status: BookingStatus.CANCELLED,
          count: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          status: BookingStatus.COMPLETED,
          count: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
      ],
      byMonth: [],
    });

    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
    const sqlArg = mockPrisma.$queryRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(sqlArg.sql).toContain(
      "TO_CHAR(\"booked_at\" AT TIME ZONE 'UTC', 'YYYY-MM')",
    );
    expect(sqlArg.sql).toContain('COUNT(*)::bigint AS "count"');
    expect(sqlArg.sql).toContain(
      'COALESCE(SUM("total_price"), 0)::bigint AS "gross_amount"',
    );
    expect(sqlArg.sql).toContain(
      'COALESCE(SUM("cancellation_fee"), 0)::bigint AS "cancellation_fees"',
    );
    expect(sqlArg.sql).not.toContain("WHERE");
    expect(sqlArg.values).toEqual([]);
  });

  it("aggregates multi-month rows sorted ascending with realizedRevenue semantics across all 5 statuses", async () => {
    // Deliberately return unsorted months to verify ascending sorting
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        month: "2027-02",
        status: BookingStatus.COMPLETED,
        count: 2n,
        gross_amount: 400_000n,
        cancellation_fees: 0n,
      },
      {
        month: "2027-02",
        status: BookingStatus.REJECTED,
        count: 1n,
        gross_amount: 150_000n,
        cancellation_fees: 0n,
      },
      {
        month: "2026-12",
        status: BookingStatus.PENDING,
        count: 1n,
        gross_amount: 100_000n,
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 3n,
        gross_amount: 450_000n,
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CANCELLED,
        count: 2n,
        gross_amount: 300_000n,
        cancellation_fees: 75_000n,
      },
    ]);

    const report = await service.getBookingsReport({});

    expect(report.totalBookings).toBe(9);
    expect(report.grossAmount).toBe(1_400_000);
    expect(report.cancellationFees).toBe(75_000);
    // CONFIRMED (450_000) + COMPLETED (400_000) + CANCELLED fees (75_000)
    expect(report.realizedRevenue).toBe(925_000);

    expect(report.byStatus).toEqual([
      {
        status: BookingStatus.PENDING,
        count: 1,
        grossAmount: 100_000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        status: BookingStatus.CONFIRMED,
        count: 3,
        grossAmount: 450_000,
        cancellationFees: 0,
        realizedRevenue: 450_000,
      },
      {
        status: BookingStatus.REJECTED,
        count: 1,
        grossAmount: 150_000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        status: BookingStatus.CANCELLED,
        count: 2,
        grossAmount: 300_000,
        cancellationFees: 75_000,
        realizedRevenue: 75_000,
      },
      {
        status: BookingStatus.COMPLETED,
        count: 2,
        grossAmount: 400_000,
        cancellationFees: 0,
        realizedRevenue: 400_000,
      },
    ]);

    expect(report.byMonth).toEqual([
      {
        month: "2026-12",
        totalBookings: 1,
        pendingCount: 1,
        confirmedCount: 0,
        rejectedCount: 0,
        cancelledCount: 0,
        completedCount: 0,
        grossAmount: 100_000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        month: "2027-01",
        totalBookings: 5,
        pendingCount: 0,
        confirmedCount: 3,
        rejectedCount: 0,
        cancelledCount: 2,
        completedCount: 0,
        grossAmount: 750_000,
        cancellationFees: 75_000,
        realizedRevenue: 525_000,
      },
      {
        month: "2027-02",
        totalBookings: 3,
        pendingCount: 0,
        confirmedCount: 0,
        rejectedCount: 1,
        cancelledCount: 0,
        completedCount: 2,
        grossAmount: 550_000,
        cancellationFees: 0,
        realizedRevenue: 400_000,
      },
    ]);
  });

  it("parses bigint, safe integer number, numeric string, and Decimal-like aggregate values", async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        month: "2027-03",
        status: BookingStatus.CONFIRMED,
        count: 2,
        gross_amount: "300000",
        cancellation_fees: { toString: () => "0" },
      },
      {
        month: "2027-03",
        status: BookingStatus.CANCELLED,
        count: "1",
        gross_amount: { toString: () => "200000" },
        cancellation_fees: 100_000,
      },
      {
        month: "2027-03",
        status: BookingStatus.COMPLETED,
        count: { toString: () => "3" },
        gross_amount: 900_000n,
        cancellation_fees: "0",
      },
    ]);

    const report = await service.getBookingsReport({});

    expect(report.totalBookings).toBe(6);
    expect(report.grossAmount).toBe(1_400_000);
    expect(report.cancellationFees).toBe(100_000);
    expect(report.realizedRevenue).toBe(1_300_000);
    expect(report.byMonth).toEqual([
      {
        month: "2027-03",
        totalBookings: 6,
        pendingCount: 0,
        confirmedCount: 2,
        rejectedCount: 0,
        cancelledCount: 1,
        completedCount: 3,
        grossAmount: 1_400_000,
        cancellationFees: 100_000,
        realizedRevenue: 1_300_000,
      },
    ]);
  });

  it("passes parameterized UTC date bounds to $queryRaw for single-sided and bounded queries", async () => {
    await service.getBookingsReport({ from: "2027-01-01T00:00:00.000Z" });
    const fromSql = mockPrisma.$queryRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(fromSql.sql).toContain('WHERE "booked_at" >= ?');
    expect(fromSql.sql).not.toContain('"booked_at" <=');
    expect(fromSql.values).toEqual([new Date("2027-01-01T00:00:00.000Z")]);

    await service.getBookingsReport({ to: "2027-01-31T23:59:59+07:00" });
    const toSql = mockPrisma.$queryRaw.mock.calls[1]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(toSql.sql).toContain('WHERE "booked_at" <= ?');
    expect(toSql.sql).not.toContain('"booked_at" >=');
    expect(toSql.values).toEqual([new Date("2027-01-31T16:59:59.000Z")]);

    await service.getBookingsReport({
      from: "2027-01-01T07:00:00+07:00",
      to: "2027-01-01T00:00:00.000Z",
    });
    const equalBoundsSql = mockPrisma.$queryRaw.mock.calls[2]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(equalBoundsSql.sql).toContain(
      'WHERE "booked_at" >= ? AND "booked_at" <= ?',
    );
    expect(equalBoundsSql.values).toEqual([
      new Date("2027-01-01T00:00:00.000Z"),
      new Date("2027-01-01T00:00:00.000Z"),
    ]);
  });

  it("throws 400 INVALID_TIME_RANGE when from > to without querying the database", async () => {
    await expectHttpErrorCode(
      service.getBookingsReport({
        from: "2027-02-01T00:00:00.000Z",
        to: "2027-01-31T23:59:59.999Z",
      }),
      BadRequestException,
      "INVALID_TIME_RANGE",
    );

    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("fails closed on malformed raw aggregate values or overflow beyond MAX_SAFE_INTEGER", async () => {
    const invalidRawRows: Array<Record<string, unknown>> = [
      {
        month: "2027-01",
        status: "UNKNOWN",
        count: 1n,
        gross_amount: 100n,
        cancellation_fees: 0n,
      },
      {
        month: "invalid-month",
        status: BookingStatus.PENDING,
        count: 1n,
        gross_amount: 100n,
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: -1n,
        gross_amount: 100n,
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1.5,
        gross_amount: 100n,
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1n,
        gross_amount: "not-a-number",
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1n,
        gross_amount: {},
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1n,
        gross_amount: [100],
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1n,
        gross_amount: null,
        cancellation_fees: 0n,
      },
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1n,
        gross_amount: BigInt(Number.MAX_SAFE_INTEGER) + 1n,
        cancellation_fees: 0n,
      },
    ];

    for (const row of invalidRawRows) {
      mockPrisma.$queryRaw.mockResolvedValueOnce([row]);
      await expect(service.getBookingsReport({})).rejects.toThrow(
        InternalServerErrorException,
      );
    }

    // Overflow during BigInt summation across rows
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      {
        month: "2027-01",
        status: BookingStatus.CONFIRMED,
        count: 1n,
        gross_amount: BigInt(Number.MAX_SAFE_INTEGER),
        cancellation_fees: 0n,
      },
      {
        month: "2027-02",
        status: BookingStatus.PENDING,
        count: 1n,
        gross_amount: 1n,
        cancellation_fees: 0n,
      },
    ]);
    await expectHttpErrorCode(
      service.getBookingsReport({}),
      InternalServerErrorException,
      "INVALID_MONETARY_AMOUNT",
    );
  });
});
