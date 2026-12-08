import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from "@nestjs/common";
import { BookingMode, BookingStatus } from "@prisma/client";
import { BookingSummaryDto } from "./dto/bookings-response.dto";

export const CANCELLATION_FREE_WINDOW_MS = 86_400_000;

export interface ResolveBookingAllocationParams {
  bookingMode: BookingMode;
  unitPrice: number;
  scheduleCapacity: number;
  bookedCount: number;
  quantity: number;
  requestedExclusive?: boolean;
}

export interface BookingAllocationResult {
  isExclusive: boolean;
  reservedSeats: number;
  totalPrice: bigint;
}

export interface CalculateCustomerCancellationFeeParams {
  status: BookingStatus;
  totalPrice: bigint;
  slotStartTime: Date;
  now: Date;
}

export interface BookingSummaryRow {
  id: string;
  customerId: string;
  scheduleId: string;
  processedById: string | null;
  cancelledById: string | null;
  quantity: number;
  isExclusive: boolean;
  reservedSeats: number;
  status: BookingStatus;
  unitPrice: number;
  totalPrice: bigint;
  cancellationFee: bigint;
  bookedAt: Date;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  customer: {
    id: string;
    email: string;
    fullName: string;
  };
  schedule: {
    id: string;
    serviceUnitId: string;
    serviceId: string;
    startTime: Date;
    endTime: Date;
    capacity: number;
    bookedCount: number;
    isActive: boolean;
    serviceUnit: {
      id: string;
      name: string;
      isActive: boolean;
    };
    service: {
      id: string;
      name: string;
      durationMinutes: number;
      price: number;
      bookingMode: BookingMode;
      isActive: boolean;
      provider: {
        id: string;
        name: string;
        isActive: boolean;
      };
      category: {
        id: string;
        name: string;
        slug: string;
        isActive: boolean;
      };
    };
  };
}

/** Converts a non-negative monetary VND value (`bigint | number`) to a safe JS integer. */
export function toSafeVndNumber(value: bigint | number): number {
  if (typeof value === "bigint") {
    if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new InternalServerErrorException({
        code: "INVALID_MONETARY_AMOUNT",
        message: "Monetary amount exceeds safe integer bounds",
      });
    }
    return Number(value);
  }

  if (!Number.isSafeInteger(value) || value < 0) {
    throw new InternalServerErrorException({
      code: "INVALID_MONETARY_AMOUNT",
      message: "Monetary amount must be a non-negative safe integer",
    });
  }
  return value === 0 ? 0 : value;
}

function allocateSharedSeats(
  unitPrice: number,
  scheduleCapacity: number,
  bookedCount: number,
  quantity: number,
): BookingAllocationResult {
  if (BigInt(bookedCount) + BigInt(quantity) > BigInt(scheduleCapacity)) {
    throw new ConflictException({
      code: "INSUFFICIENT_CAPACITY",
      message: "Schedule does not have enough remaining capacity",
    });
  }

  return {
    isExclusive: false,
    reservedSeats: quantity,
    totalPrice: BigInt(unitPrice) * BigInt(quantity),
  };
}

function allocateExclusiveSeats(
  scheduleCapacity: number,
  bookedCount: number,
  quantity: number,
  totalPrice: bigint,
): BookingAllocationResult {
  if (bookedCount > 0) {
    throw new ConflictException({
      code: "SLOT_NOT_EMPTY",
      message: "Exclusive booking requires an empty schedule slot",
    });
  }
  if (quantity > scheduleCapacity) {
    throw new ConflictException({
      code: "INSUFFICIENT_CAPACITY",
      message: "Requested quantity exceeds schedule capacity",
    });
  }

  return {
    isExclusive: true,
    reservedSeats: scheduleCapacity,
    totalPrice,
  };
}

/**
 * Resolves exclusivity, seat reservation count, and total VND price for a booking
 * request based on the service's booking mode and current slot occupancy.
 */
export function resolveBookingAllocation({
  bookingMode,
  unitPrice,
  scheduleCapacity,
  bookedCount,
  quantity,
  requestedExclusive,
}: ResolveBookingAllocationParams): BookingAllocationResult {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new BadRequestException({
      code: "INVALID_BOOKING_QUANTITY",
      message: "Booking quantity must be a positive safe integer",
    });
  }

  const safeUnitPrice = toSafeVndNumber(unitPrice);
  if (!Number.isSafeInteger(scheduleCapacity) || scheduleCapacity < 1) {
    throw new InternalServerErrorException({
      code: "INVALID_SCHEDULE_STATE",
      message: "Schedule capacity must be a positive safe integer",
    });
  }
  if (!Number.isSafeInteger(bookedCount) || bookedCount < 0) {
    throw new InternalServerErrorException({
      code: "INVALID_SCHEDULE_STATE",
      message: "Schedule bookedCount must be a non-negative safe integer",
    });
  }

  switch (bookingMode) {
    case BookingMode.SHARED_ONLY: {
      if (requestedExclusive === true) {
        throw new BadRequestException({
          code: "EXCLUSIVE_NOT_ALLOWED",
          message: "This service only supports shared bookings",
        });
      }
      return allocateSharedSeats(
        safeUnitPrice,
        scheduleCapacity,
        bookedCount,
        quantity,
      );
    }
    case BookingMode.EXCLUSIVE_ONLY: {
      if (requestedExclusive === false) {
        throw new BadRequestException({
          code: "SHARED_NOT_ALLOWED",
          message: "This service only supports exclusive bookings",
        });
      }
      return allocateExclusiveSeats(
        scheduleCapacity,
        bookedCount,
        quantity,
        BigInt(safeUnitPrice),
      );
    }
    case BookingMode.BOTH: {
      const isExclusive = requestedExclusive ?? false;
      return isExclusive
        ? allocateExclusiveSeats(
            scheduleCapacity,
            bookedCount,
            quantity,
            BigInt(safeUnitPrice) * BigInt(scheduleCapacity),
          )
        : allocateSharedSeats(
            safeUnitPrice,
            scheduleCapacity,
            bookedCount,
            quantity,
          );
    }
  }
}

/**
 * Computes the customer cancellation fee in VND (`bigint`):
 * `0n` for `PENDING` or `CONFIRMED` >= 24h before `slotStartTime`, and
 * 50% rounded half-up for `CONFIRMED` < 24h before `slotStartTime`.
 */
export function calculateCustomerCancellationFee({
  status,
  totalPrice,
  slotStartTime,
  now,
}: CalculateCustomerCancellationFeeParams): bigint {
  if (totalPrice < 0n) {
    throw new InternalServerErrorException({
      code: "INVALID_MONETARY_AMOUNT",
      message: "Monetary amount must be non-negative",
    });
  }

  const msUntilStart = slotStartTime.getTime() - now.getTime();
  if (Number.isNaN(msUntilStart) || msUntilStart <= 0) {
    throw new BadRequestException({
      code: "PAST_SCHEDULE_CANCELLATION",
      message: "Cannot cancel a booking at or after schedule startTime",
    });
  }

  if (status === BookingStatus.PENDING) {
    return 0n;
  }

  if (status === BookingStatus.CONFIRMED) {
    if (msUntilStart >= CANCELLATION_FREE_WINDOW_MS) {
      return 0n;
    }
    // Round half-up: `(totalPrice + 1n) / 2n` matches Math.round(totalPrice * 0.5) exactly in BigInt.
    return (totalPrice + 1n) / 2n;
  }

  throw new ConflictException({
    code: "INVALID_BOOKING_TRANSITION",
    message: `Cannot cancel a booking in ${status} status`,
  });
}

/** Maps a persisted booking row to the API summary DTO, validating BigInt monetary bounds. */
export function mapBookingToSummaryDto(
  row: BookingSummaryRow,
): BookingSummaryDto {
  return {
    id: row.id,
    customerId: row.customerId,
    scheduleId: row.scheduleId,
    processedById: row.processedById,
    cancelledById: row.cancelledById,
    quantity: row.quantity,
    isExclusive: row.isExclusive,
    reservedSeats: row.reservedSeats,
    status: row.status,
    unitPrice: toSafeVndNumber(row.unitPrice),
    totalPrice: toSafeVndNumber(row.totalPrice),
    cancellationFee: toSafeVndNumber(row.cancellationFee),
    bookedAt: row.bookedAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    customer: {
      id: row.customer.id,
      email: row.customer.email,
      fullName: row.customer.fullName,
    },
    schedule: {
      id: row.schedule.id,
      serviceUnitId: row.schedule.serviceUnitId,
      serviceId: row.schedule.serviceId,
      startTime: row.schedule.startTime,
      endTime: row.schedule.endTime,
      capacity: row.schedule.capacity,
      bookedCount: row.schedule.bookedCount,
      isActive: row.schedule.isActive,
      serviceUnit: {
        id: row.schedule.serviceUnit.id,
        name: row.schedule.serviceUnit.name,
        isActive: row.schedule.serviceUnit.isActive,
      },
      service: {
        id: row.schedule.service.id,
        name: row.schedule.service.name,
        durationMinutes: row.schedule.service.durationMinutes,
        price: row.schedule.service.price,
        bookingMode: row.schedule.service.bookingMode,
        isActive: row.schedule.service.isActive,
        provider: {
          id: row.schedule.service.provider.id,
          name: row.schedule.service.provider.name,
          isActive: row.schedule.service.provider.isActive,
        },
        category: {
          id: row.schedule.service.category.id,
          name: row.schedule.service.category.name,
          slug: row.schedule.service.category.slug,
          isActive: row.schedule.service.category.isActive,
        },
      },
    },
  };
}
