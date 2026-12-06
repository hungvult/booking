import { Injectable, InternalServerErrorException } from "@nestjs/common";
import { BookingStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { resolveUtcDateRange } from "../../common/utils/date-range.util";
import { toSafeVndNumber } from "../bookings/booking-policy.util";
import { BookingsReportQueryDto } from "./dto/bookings-report-query.dto";
import {
  BookingsReportResponseDto,
  MonthlyBookingsReportItemDto,
  StatusBreakdownItemDto,
} from "./dto/bookings-report-response.dto";

const BOOKING_STATUS_ORDER: readonly BookingStatus[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.REJECTED,
  BookingStatus.CANCELLED,
  BookingStatus.COMPLETED,
];

const BOOKING_STATUS_SET = new Set<string>(BOOKING_STATUS_ORDER);
const INTEGER_STRING_REGEX = /^-?\d+$/;
const UTC_MONTH_REGEX = /^\d{4}-\d{2}$/;

interface RawBookingReportRow {
  month: unknown;
  status: unknown;
  count: unknown;
  gross_amount: unknown;
  cancellation_fees: unknown;
}

interface AggregateTotals {
  grossAmount: bigint;
  cancellationFees: bigint;
  realizedRevenue: bigint;
}

interface StatusAccumulator extends AggregateTotals {
  count: bigint;
}

interface MonthlyAccumulator extends AggregateTotals {
  month: string;
  totalBookings: bigint;
  statusCounts: Record<BookingStatus, bigint>;
}

function createStatusAccumulator(): StatusAccumulator {
  return {
    count: 0n,
    grossAmount: 0n,
    cancellationFees: 0n,
    realizedRevenue: 0n,
  };
}

function createMonthlyAccumulator(month: string): MonthlyAccumulator {
  return {
    month,
    totalBookings: 0n,
    grossAmount: 0n,
    cancellationFees: 0n,
    realizedRevenue: 0n,
    statusCounts: {
      [BookingStatus.PENDING]: 0n,
      [BookingStatus.CONFIRMED]: 0n,
      [BookingStatus.REJECTED]: 0n,
      [BookingStatus.CANCELLED]: 0n,
      [BookingStatus.COMPLETED]: 0n,
    },
  };
}

function parseReportMonth(raw: unknown): string {
  if (typeof raw !== "string" || !UTC_MONTH_REGEX.test(raw)) {
    throw new InternalServerErrorException({
      code: "INVALID_REPORT_AGGREGATE",
      message: "Unexpected month format in bookings report aggregate",
    });
  }
  return raw;
}

function parseBookingStatus(raw: unknown): BookingStatus {
  if (typeof raw !== "string" || !BOOKING_STATUS_SET.has(raw)) {
    throw new InternalServerErrorException({
      code: "INVALID_REPORT_AGGREGATE",
      message: "Unexpected booking status in bookings report aggregate",
    });
  }
  return raw as BookingStatus;
}

function toBigInt(raw: unknown, fieldName: string): bigint {
  if (typeof raw === "bigint") {
    return raw;
  }

  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw)) {
      throw new InternalServerErrorException({
        code: "INVALID_REPORT_AGGREGATE",
        message: `Report aggregate ${fieldName} must be a safe integer`,
      });
    }
    return BigInt(raw);
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!INTEGER_STRING_REGEX.test(trimmed)) {
      throw new InternalServerErrorException({
        code: "INVALID_REPORT_AGGREGATE",
        message: `Report aggregate ${fieldName} is not a valid integer string`,
      });
    }
    return BigInt(trimmed);
  }

  if (
    typeof raw === "object" &&
    raw !== null &&
    !Array.isArray(raw) &&
    typeof (raw as { toString?: unknown }).toString === "function"
  ) {
    const stringValue = (raw as { toString: () => string }).toString().trim();
    if (INTEGER_STRING_REGEX.test(stringValue)) {
      return BigInt(stringValue);
    }
  }

  throw new InternalServerErrorException({
    code: "INVALID_REPORT_AGGREGATE",
    message: `Unsupported report aggregate type for ${fieldName}`,
  });
}

function resolveRealizedRevenue(
  status: BookingStatus,
  grossAmount: bigint,
  cancellationFees: bigint,
): bigint {
  switch (status) {
    case BookingStatus.CONFIRMED:
    case BookingStatus.COMPLETED:
      return grossAmount;
    case BookingStatus.CANCELLED:
      return cancellationFees;
    case BookingStatus.PENDING:
    case BookingStatus.REJECTED:
      return 0n;
  }
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Computes operational booking aggregates (overall totals, deterministic 5-status
   * breakdown, and ascending UTC monthly breakdown) optionally bounded by `bookedAt`.
   */
  async getBookingsReport(
    query: BookingsReportQueryDto,
  ): Promise<BookingsReportResponseDto> {
    const { fromDate, toDate } = resolveUtcDateRange(query.from, query.to);

    const conditions: Prisma.Sql[] = [];
    if (fromDate) {
      conditions.push(Prisma.sql`"booked_at" >= ${fromDate}`);
    }
    if (toDate) {
      conditions.push(Prisma.sql`"booked_at" <= ${toDate}`);
    }

    const whereClause =
      conditions.length > 0
        ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
        : Prisma.empty;

    const rows = await this.prisma.$queryRaw<RawBookingReportRow[]>(Prisma.sql`
      SELECT
        TO_CHAR("booked_at" AT TIME ZONE 'UTC', 'YYYY-MM') AS "month",
        "status"::text AS "status",
        COUNT(*)::bigint AS "count",
        COALESCE(SUM("total_price"), 0)::bigint AS "gross_amount",
        COALESCE(SUM("cancellation_fee"), 0)::bigint AS "cancellation_fees"
      FROM "bookings"
      ${whereClause}
      GROUP BY TO_CHAR("booked_at" AT TIME ZONE 'UTC', 'YYYY-MM'), "status"
      ORDER BY "month" ASC
    `);

    const byStatusMap: Record<BookingStatus, StatusAccumulator> = {
      [BookingStatus.PENDING]: createStatusAccumulator(),
      [BookingStatus.CONFIRMED]: createStatusAccumulator(),
      [BookingStatus.REJECTED]: createStatusAccumulator(),
      [BookingStatus.CANCELLED]: createStatusAccumulator(),
      [BookingStatus.COMPLETED]: createStatusAccumulator(),
    };
    const monthMap = new Map<string, MonthlyAccumulator>();

    let totalBookings = 0n;
    let totalGrossAmount = 0n;
    let totalCancellationFees = 0n;
    let totalRealizedRevenue = 0n;

    for (const row of rows) {
      const month = parseReportMonth(row.month);
      const status = parseBookingStatus(row.status);
      const count = toBigInt(row.count, "count");
      const grossAmount = toBigInt(row.gross_amount, "gross_amount");
      const cancellationFees = toBigInt(
        row.cancellation_fees,
        "cancellation_fees",
      );

      // Validate per-row non-negative safe integer bounds before accumulating.
      toSafeVndNumber(count);
      toSafeVndNumber(grossAmount);
      toSafeVndNumber(cancellationFees);

      const realizedRevenue = resolveRealizedRevenue(
        status,
        grossAmount,
        cancellationFees,
      );

      totalBookings += count;
      totalGrossAmount += grossAmount;
      totalCancellationFees += cancellationFees;
      totalRealizedRevenue += realizedRevenue;

      const statusBucket = byStatusMap[status];
      statusBucket.count += count;
      statusBucket.grossAmount += grossAmount;
      statusBucket.cancellationFees += cancellationFees;
      statusBucket.realizedRevenue += realizedRevenue;

      let monthBucket = monthMap.get(month);
      if (!monthBucket) {
        monthBucket = createMonthlyAccumulator(month);
        monthMap.set(month, monthBucket);
      }
      monthBucket.totalBookings += count;
      monthBucket.statusCounts[status] += count;
      monthBucket.grossAmount += grossAmount;
      monthBucket.cancellationFees += cancellationFees;
      monthBucket.realizedRevenue += realizedRevenue;
    }

    const byStatus: StatusBreakdownItemDto[] = BOOKING_STATUS_ORDER.map(
      (status) => {
        const bucket = byStatusMap[status];
        return {
          status,
          count: toSafeVndNumber(bucket.count),
          grossAmount: toSafeVndNumber(bucket.grossAmount),
          cancellationFees: toSafeVndNumber(bucket.cancellationFees),
          realizedRevenue: toSafeVndNumber(bucket.realizedRevenue),
        };
      },
    );

    const byMonth: MonthlyBookingsReportItemDto[] = Array.from(
      monthMap.values(),
    )
      .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0))
      .map((bucket) => ({
        month: bucket.month,
        totalBookings: toSafeVndNumber(bucket.totalBookings),
        pendingCount: toSafeVndNumber(
          bucket.statusCounts[BookingStatus.PENDING],
        ),
        confirmedCount: toSafeVndNumber(
          bucket.statusCounts[BookingStatus.CONFIRMED],
        ),
        rejectedCount: toSafeVndNumber(
          bucket.statusCounts[BookingStatus.REJECTED],
        ),
        cancelledCount: toSafeVndNumber(
          bucket.statusCounts[BookingStatus.CANCELLED],
        ),
        completedCount: toSafeVndNumber(
          bucket.statusCounts[BookingStatus.COMPLETED],
        ),
        grossAmount: toSafeVndNumber(bucket.grossAmount),
        cancellationFees: toSafeVndNumber(bucket.cancellationFees),
        realizedRevenue: toSafeVndNumber(bucket.realizedRevenue),
      }));

    return {
      totalBookings: toSafeVndNumber(totalBookings),
      grossAmount: toSafeVndNumber(totalGrossAmount),
      cancellationFees: toSafeVndNumber(totalCancellationFees),
      realizedRevenue: toSafeVndNumber(totalRealizedRevenue),
      byStatus,
      byMonth,
    };
  }
}
