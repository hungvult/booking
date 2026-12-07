import {
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
} from "@nestjs/common";
import { BookingMode, BookingStatus } from "@prisma/client";
import {
  BookingSummaryRow,
  calculateCustomerCancellationFee,
  mapBookingToSummaryDto,
  resolveBookingAllocation,
  toSafeVndNumber,
} from "./booking-policy.util";

function expectHttpError(
  fn: () => unknown,
  ErrorClass: new (...args: any[]) => HttpException,
  expectedCode?: string,
): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(ErrorClass);
  if (expectedCode !== undefined && caught instanceof HttpException) {
    const response = caught.getResponse();
    expect(typeof response === "object" && response !== null).toBe(true);
    expect((response as { code?: unknown }).code).toBe(expectedCode);
  }
}

describe("booking-policy.util", () => {
  describe("toSafeVndNumber", () => {
    it("converts non-negative safe integers from bigint and number", () => {
      expect(toSafeVndNumber(0)).toBe(0);
      expect(Object.is(toSafeVndNumber(-0), 0)).toBe(true);
      expect(toSafeVndNumber(0n)).toBe(0);
      expect(toSafeVndNumber(150_000)).toBe(150_000);
      expect(toSafeVndNumber(10_000_000_000_000n)).toBe(10_000_000_000_000);
      expect(toSafeVndNumber(BigInt(Number.MAX_SAFE_INTEGER))).toBe(
        Number.MAX_SAFE_INTEGER,
      );
      expect(toSafeVndNumber(Number.MAX_SAFE_INTEGER)).toBe(
        Number.MAX_SAFE_INTEGER,
      );
    });

    it("throws InternalServerErrorException on unsafe, negative, or non-integer values", () => {
      const unsafeValues: Array<bigint | number> = [
        -1,
        -1n,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.MAX_SAFE_INTEGER + 1,
        BigInt(Number.MAX_SAFE_INTEGER) + 1n,
        10n ** 20n,
      ];

      for (const value of unsafeValues) {
        expectHttpError(
          () => toSafeVndNumber(value),
          InternalServerErrorException,
          "INVALID_MONETARY_AMOUNT",
        );
      }
    });
  });

  describe("resolveBookingAllocation", () => {
    it("rejects non-positive, non-safe-integer, or fractional quantity with 400 BadRequestException", () => {
      for (const quantity of [
        0,
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        expectHttpError(
          () =>
            resolveBookingAllocation({
              bookingMode: BookingMode.SHARED_ONLY,
              unitPrice: 100_000,
              scheduleCapacity: 10,
              bookedCount: 0,
              quantity,
            }),
          BadRequestException,
          "INVALID_BOOKING_QUANTITY",
        );
      }
    });

    it("fails closed with 500 InternalServerErrorException on corrupt unitPrice, scheduleCapacity, or bookedCount", () => {
      for (const unitPrice of [
        -1,
        1.5,
        Number.NaN,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        expectHttpError(
          () =>
            resolveBookingAllocation({
              bookingMode: BookingMode.SHARED_ONLY,
              unitPrice,
              scheduleCapacity: 10,
              bookedCount: 0,
              quantity: 1,
            }),
          InternalServerErrorException,
          "INVALID_MONETARY_AMOUNT",
        );
      }

      for (const scheduleCapacity of [
        0,
        -1,
        1.5,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        expectHttpError(
          () =>
            resolveBookingAllocation({
              bookingMode: BookingMode.SHARED_ONLY,
              unitPrice: 100_000,
              scheduleCapacity,
              bookedCount: 0,
              quantity: 1,
            }),
          InternalServerErrorException,
          "INVALID_SCHEDULE_STATE",
        );
      }

      for (const bookedCount of [
        -1,
        1.5,
        Number.NaN,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        expectHttpError(
          () =>
            resolveBookingAllocation({
              bookingMode: BookingMode.SHARED_ONLY,
              unitPrice: 100_000,
              scheduleCapacity: 10,
              bookedCount,
              quantity: 1,
            }),
          InternalServerErrorException,
          "INVALID_SCHEDULE_STATE",
        );
      }
    });

    it("handles SHARED_ONLY allocations, exclusivity rejection, capacity conflicts, and BigInt pricing", () => {
      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.SHARED_ONLY,
          unitPrice: 150_000,
          scheduleCapacity: 10,
          bookedCount: 7,
          quantity: 3,
        }),
      ).toEqual({
        isExclusive: false,
        reservedSeats: 3,
        totalPrice: 450_000n,
      });

      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.SHARED_ONLY,
          unitPrice: 0,
          scheduleCapacity: 5,
          bookedCount: 0,
          quantity: 2,
          requestedExclusive: false,
        }),
      ).toEqual({
        isExclusive: false,
        reservedSeats: 2,
        totalPrice: 0n,
      });

      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.SHARED_ONLY,
          unitPrice: 1_000_000_000,
          scheduleCapacity: 10_000,
          bookedCount: 0,
          quantity: 10_000,
        }),
      ).toEqual({
        isExclusive: false,
        reservedSeats: 10_000,
        totalPrice: 10_000_000_000_000n,
      });

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.SHARED_ONLY,
            unitPrice: 150_000,
            scheduleCapacity: 10,
            bookedCount: 0,
            quantity: 2,
            requestedExclusive: true,
          }),
        BadRequestException,
        "EXCLUSIVE_NOT_ALLOWED",
      );

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.SHARED_ONLY,
            unitPrice: 150_000,
            scheduleCapacity: 10,
            bookedCount: 8,
            quantity: 3,
          }),
        ConflictException,
        "INSUFFICIENT_CAPACITY",
      );
    });

    it("handles EXCLUSIVE_ONLY allocations with flat rate, shared rejection, and empty-slot/capacity conflicts", () => {
      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.EXCLUSIVE_ONLY,
          unitPrice: 800_000,
          scheduleCapacity: 6,
          bookedCount: 0,
          quantity: 4,
        }),
      ).toEqual({
        isExclusive: true,
        reservedSeats: 6,
        totalPrice: 800_000n,
      });

      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.EXCLUSIVE_ONLY,
          unitPrice: 800_000,
          scheduleCapacity: 6,
          bookedCount: 0,
          quantity: 1,
          requestedExclusive: true,
        }),
      ).toEqual({
        isExclusive: true,
        reservedSeats: 6,
        totalPrice: 800_000n,
      });

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.EXCLUSIVE_ONLY,
            unitPrice: 800_000,
            scheduleCapacity: 6,
            bookedCount: 0,
            quantity: 2,
            requestedExclusive: false,
          }),
        BadRequestException,
        "SHARED_NOT_ALLOWED",
      );

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.EXCLUSIVE_ONLY,
            unitPrice: 800_000,
            scheduleCapacity: 6,
            bookedCount: 1,
            quantity: 1,
          }),
        ConflictException,
        "SLOT_NOT_EMPTY",
      );

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.EXCLUSIVE_ONLY,
            unitPrice: 800_000,
            scheduleCapacity: 6,
            bookedCount: 0,
            quantity: 7,
          }),
        ConflictException,
        "INSUFFICIENT_CAPACITY",
      );
    });

    it("handles BOTH mode defaulting to shared and full-capacity exclusive buyout", () => {
      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.BOTH,
          unitPrice: 250_000,
          scheduleCapacity: 4,
          bookedCount: 1,
          quantity: 2,
        }),
      ).toEqual({
        isExclusive: false,
        reservedSeats: 2,
        totalPrice: 500_000n,
      });

      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.BOTH,
          unitPrice: 250_000,
          scheduleCapacity: 4,
          bookedCount: 0,
          quantity: 2,
          requestedExclusive: true,
        }),
      ).toEqual({
        isExclusive: true,
        reservedSeats: 4,
        totalPrice: 1_000_000n,
      });

      expect(
        resolveBookingAllocation({
          bookingMode: BookingMode.BOTH,
          unitPrice: 1_000_000_000,
          scheduleCapacity: 10_000,
          bookedCount: 0,
          quantity: 1,
          requestedExclusive: true,
        }),
      ).toEqual({
        isExclusive: true,
        reservedSeats: 10_000,
        totalPrice: 10_000_000_000_000n,
      });

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.BOTH,
            unitPrice: 250_000,
            scheduleCapacity: 4,
            bookedCount: 3,
            quantity: 2,
            requestedExclusive: false,
          }),
        ConflictException,
        "INSUFFICIENT_CAPACITY",
      );

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.BOTH,
            unitPrice: 250_000,
            scheduleCapacity: 4,
            bookedCount: 1,
            quantity: 1,
            requestedExclusive: true,
          }),
        ConflictException,
        "SLOT_NOT_EMPTY",
      );

      expectHttpError(
        () =>
          resolveBookingAllocation({
            bookingMode: BookingMode.BOTH,
            unitPrice: 250_000,
            scheduleCapacity: 4,
            bookedCount: 0,
            quantity: 5,
            requestedExclusive: true,
          }),
        ConflictException,
        "INSUFFICIENT_CAPACITY",
      );
    });
  });

  describe("calculateCustomerCancellationFee", () => {
    const slotStartTime = new Date("2027-01-10T10:00:00.000Z");

    it("fails closed with 500 INVALID_MONETARY_AMOUNT when totalPrice is negative before evaluating timing/status", () => {
      for (const totalPrice of [-1n, -3n]) {
        expectHttpError(
          () =>
            calculateCustomerCancellationFee({
              status: BookingStatus.CANCELLED,
              totalPrice,
              slotStartTime,
              now: new Date("2027-01-10T10:00:00.000Z"),
            }),
          InternalServerErrorException,
          "INVALID_MONETARY_AMOUNT",
        );
      }
    });

    it("blocks cancellations at or after schedule startTime with 400 PAST_SCHEDULE_CANCELLATION", () => {
      const boundaryTimes = [
        new Date("2027-01-10T10:00:00.000Z"),
        new Date("2027-01-10T10:00:00.001Z"),
      ];

      for (const now of boundaryTimes) {
        expectHttpError(
          () =>
            calculateCustomerCancellationFee({
              status: BookingStatus.PENDING,
              totalPrice: 200_000n,
              slotStartTime,
              now,
            }),
          BadRequestException,
          "PAST_SCHEDULE_CANCELLATION",
        );
      }
    });

    it("charges 0n for PENDING bookings regardless of 24h window", () => {
      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.PENDING,
          totalPrice: 75_001n,
          slotStartTime,
          now: new Date(slotStartTime.getTime() - 1_000),
        }),
      ).toBe(0n);
    });

    it("charges 0n for CONFIRMED bookings >= 24h before startTime and 50% rounded VND when < 24h", () => {
      const exact24hBefore = new Date(slotStartTime.getTime() - 86_400_000);
      const over24hBefore = new Date(slotStartTime.getTime() - 86_400_001);
      const under24hBefore = new Date(slotStartTime.getTime() - 86_399_999);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 75_001n,
          slotStartTime,
          now: over24hBefore,
        }),
      ).toBe(0n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 75_001n,
          slotStartTime,
          now: exact24hBefore,
        }),
      ).toBe(0n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 0n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(0n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 1n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(1n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 2n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(1n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 75_001n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(37_501n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 300_000n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(150_000n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: 10_000_000_000_000n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(5_000_000_000_000n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: BigInt(Number.MAX_SAFE_INTEGER),
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(4_503_599_627_370_496n);

      expect(
        calculateCustomerCancellationFee({
          status: BookingStatus.CONFIRMED,
          totalPrice: BigInt(Number.MAX_SAFE_INTEGER) + 2n,
          slotStartTime,
          now: under24hBefore,
        }),
      ).toBe(4_503_599_627_370_497n);
    });

    it("throws 409 ConflictException for terminal booking states", () => {
      const beforeStart = new Date(slotStartTime.getTime() - 100_000);

      for (const status of [
        BookingStatus.CANCELLED,
        BookingStatus.REJECTED,
        BookingStatus.COMPLETED,
      ]) {
        expectHttpError(
          () =>
            calculateCustomerCancellationFee({
              status,
              totalPrice: 100_000n,
              slotStartTime,
              now: beforeStart,
            }),
          ConflictException,
          "INVALID_BOOKING_TRANSITION",
        );
      }
    });
  });

  describe("mapBookingToSummaryDto", () => {
    it("maps BookingSummaryRow and safely converts BigInt monetary fields to numbers", () => {
      const bookedAt = new Date("2027-01-01T08:00:00.000Z");
      const createdAt = new Date("2027-01-01T08:00:00.000Z");
      const updatedAt = new Date("2027-01-02T08:00:00.000Z");
      const startTime = new Date("2027-01-10T09:00:00.000Z");
      const endTime = new Date("2027-01-10T10:00:00.000Z");

      const row: BookingSummaryRow = {
        id: "11111111-1111-4111-8111-111111111111",
        customerId: "22222222-2222-4222-8222-222222222222",
        scheduleId: "33333333-3333-4333-8333-333333333333",
        processedById: "44444444-4444-4444-8444-444444444444",
        cancelledById: null,
        quantity: 10_000,
        isExclusive: false,
        reservedSeats: 10_000,
        status: BookingStatus.CONFIRMED,
        unitPrice: 1_000_000_000,
        totalPrice: 10_000_000_000_000n,
        cancellationFee: 37_501n,
        bookedAt,
        cancelledAt: null,
        createdAt,
        updatedAt,
        customer: {
          id: "22222222-2222-4222-8222-222222222222",
          email: "customer@booking.local",
          fullName: "Nguyen Van A",
        },
        schedule: {
          id: "33333333-3333-4333-8333-333333333333",
          serviceUnitId: "88888888-8888-4888-8888-888888888888",
          serviceId: "55555555-5555-4555-8555-555555555555",
          startTime,
          endTime,
          capacity: 10_000,
          bookedCount: 10_000,
          isActive: true,
          serviceUnit: {
            id: "88888888-8888-4888-8888-888888888888",
            name: "Court A",
            isActive: true,
          },
          service: {
            id: "55555555-5555-4555-8555-555555555555",
            name: "Private Mega Pavilion",
            durationMinutes: 60,
            price: 1_000_000_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: true,
            provider: {
              id: "66666666-6666-4666-8666-666666666666",
              name: "Central Pavilion",
              isActive: true,
            },
            category: {
              id: "77777777-7777-4777-8777-777777777777",
              name: "Fitness",
              slug: "fitness",
              isActive: true,
            },
          },
        },
      };

      expect(mapBookingToSummaryDto(row)).toEqual({
        id: "11111111-1111-4111-8111-111111111111",
        customerId: "22222222-2222-4222-8222-222222222222",
        scheduleId: "33333333-3333-4333-8333-333333333333",
        processedById: "44444444-4444-4444-8444-444444444444",
        cancelledById: null,
        quantity: 10_000,
        isExclusive: false,
        reservedSeats: 10_000,
        status: BookingStatus.CONFIRMED,
        unitPrice: 1_000_000_000,
        totalPrice: 10_000_000_000_000,
        cancellationFee: 37_501,
        bookedAt,
        cancelledAt: null,
        createdAt,
        updatedAt,
        customer: {
          id: "22222222-2222-4222-8222-222222222222",
          email: "customer@booking.local",
          fullName: "Nguyen Van A",
        },
        schedule: {
          id: "33333333-3333-4333-8333-333333333333",
          serviceUnitId: "88888888-8888-4888-8888-888888888888",
          serviceId: "55555555-5555-4555-8555-555555555555",
          startTime,
          endTime,
          capacity: 10_000,
          bookedCount: 10_000,
          isActive: true,
          serviceUnit: {
            id: "88888888-8888-4888-8888-888888888888",
            name: "Court A",
            isActive: true,
          },
          service: {
            id: "55555555-5555-4555-8555-555555555555",
            name: "Private Mega Pavilion",
            durationMinutes: 60,
            price: 1_000_000_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: true,
            provider: {
              id: "66666666-6666-4666-8666-666666666666",
              name: "Central Pavilion",
              isActive: true,
            },
            category: {
              id: "77777777-7777-4777-8777-777777777777",
              name: "Fitness",
              slug: "fitness",
              isActive: true,
            },
          },
        },
      });
    });

    it("throws InternalServerErrorException when BigInt exceeds MAX_SAFE_INTEGER", () => {
      const unsafeRow: BookingSummaryRow = {
        id: "11111111-1111-4111-8111-111111111111",
        customerId: "22222222-2222-4222-8222-222222222222",
        scheduleId: "33333333-3333-4333-8333-333333333333",
        processedById: null,
        cancelledById: null,
        quantity: 1,
        isExclusive: false,
        reservedSeats: 1,
        status: BookingStatus.PENDING,
        unitPrice: 100_000,
        totalPrice: BigInt(Number.MAX_SAFE_INTEGER) + 1n,
        cancellationFee: 0n,
        bookedAt: new Date("2027-01-01T08:00:00.000Z"),
        cancelledAt: null,
        createdAt: new Date("2027-01-01T08:00:00.000Z"),
        updatedAt: new Date("2027-01-01T08:00:00.000Z"),
        customer: {
          id: "22222222-2222-4222-8222-222222222222",
          email: "customer@booking.local",
          fullName: "Nguyen Van A",
        },
        schedule: {
          id: "33333333-3333-4333-8333-333333333333",
          serviceUnitId: "88888888-8888-4888-8888-888888888888",
          serviceId: "55555555-5555-4555-8555-555555555555",
          startTime: new Date("2027-01-10T09:00:00.000Z"),
          endTime: new Date("2027-01-10T10:00:00.000Z"),
          capacity: 10,
          bookedCount: 1,
          isActive: true,
          serviceUnit: {
            id: "88888888-8888-4888-8888-888888888888",
            name: "Default",
            isActive: true,
          },
          service: {
            id: "55555555-5555-4555-8555-555555555555",
            name: "Service",
            durationMinutes: 60,
            price: 100_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: true,
            provider: {
              id: "66666666-6666-4666-8666-666666666666",
              name: "Provider",
              isActive: true,
            },
            category: {
              id: "77777777-7777-4777-8777-777777777777",
              name: "Category",
              slug: "category",
              isActive: true,
            },
          },
        },
      };

      expectHttpError(
        () => mapBookingToSummaryDto(unsafeRow),
        InternalServerErrorException,
        "INVALID_MONETARY_AMOUNT",
      );
    });
  });
});
