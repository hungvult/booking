import { BadRequestException, HttpException } from "@nestjs/common";
import { parseIsoTimestamp, resolveUtcDateRange } from "./date-range.util";

function expectBadRequestCode(fn: () => unknown, expectedCode: string): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(BadRequestException);
  if (caught instanceof HttpException) {
    const response = caught.getResponse();
    expect(typeof response === "object" && response !== null).toBe(true);
    expect((response as { code?: unknown }).code).toBe(expectedCode);
  }
}

describe("date-range.util", () => {
  describe("parseIsoTimestamp", () => {
    it("parses valid UTC and timezone-offset ISO timestamps", () => {
      const utc = parseIsoTimestamp("2027-01-10T09:00:00.000Z", "startTime");
      expect(utc.toISOString()).toBe("2027-01-10T09:00:00.000Z");

      const withOffset = parseIsoTimestamp("2027-01-10T16:00:00+07:00", "from");
      expect(withOffset.toISOString()).toBe("2027-01-10T09:00:00.000Z");
    });

    it("throws 400 INVALID_TIMESTAMP for invalid or blank timestamps", () => {
      for (const raw of ["not-a-timestamp", "", "   "]) {
        expectBadRequestCode(
          () => parseIsoTimestamp(raw, "from"),
          "INVALID_TIMESTAMP",
        );
      }
    });
  });

  describe("resolveUtcDateRange", () => {
    it("handles omitted, single-sided, ordered, and equal bounds", () => {
      expect(resolveUtcDateRange()).toEqual({
        fromDate: undefined,
        toDate: undefined,
      });

      expect(resolveUtcDateRange("2027-01-05T00:00:00.000Z")).toEqual({
        fromDate: new Date("2027-01-05T00:00:00.000Z"),
        toDate: undefined,
      });

      expect(
        resolveUtcDateRange(undefined, "2027-01-15T00:00:00.000Z"),
      ).toEqual({
        fromDate: undefined,
        toDate: new Date("2027-01-15T00:00:00.000Z"),
      });

      expect(
        resolveUtcDateRange(
          "2027-01-10T09:00:00.000Z",
          "2027-01-10T16:00:00+07:00",
        ),
      ).toEqual({
        fromDate: new Date("2027-01-10T09:00:00.000Z"),
        toDate: new Date("2027-01-10T09:00:00.000Z"),
      });
    });

    it("throws 400 INVALID_TIME_RANGE when from > to and 400 INVALID_TIMESTAMP when malformed", () => {
      expectBadRequestCode(
        () =>
          resolveUtcDateRange(
            "2027-01-12T00:00:00.000Z",
            "2027-01-10T00:00:00.000Z",
          ),
        "INVALID_TIME_RANGE",
      );

      expectBadRequestCode(
        () => resolveUtcDateRange("", "2027-01-10T00:00:00.000Z"),
        "INVALID_TIMESTAMP",
      );
      expectBadRequestCode(
        () => resolveUtcDateRange("2027-01-10T00:00:00.000Z", "bad"),
        "INVALID_TIMESTAMP",
      );
    });
  });
});
