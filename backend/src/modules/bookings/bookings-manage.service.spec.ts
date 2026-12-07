import { jest } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from "@nestjs/common";
import { BookingMode, BookingStatus } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import type { BookingSummaryRow } from "./booking-policy.util";
import { BOOKING_SUMMARY_SELECT, BookingsService } from "./bookings.service";

interface MockManageBookingsPrisma {
  schedule: {
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  booking: {
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  $queryRaw: jest.Mock<(...args: unknown[]) => Promise<Array<{ id: string }>>>;
  $transaction: jest.Mock<
    (fn: (tx: MockManageBookingsPrisma) => Promise<unknown>) => Promise<unknown>
  >;
}

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_STAFF_ID = "88888888-8888-4888-8888-888888888888";
const SERVICE_ID = "33333333-3333-4333-8333-333333333333";
const SERVICE_UNIT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SCHEDULE_ID = "44444444-4444-4444-8444-444444444444";
const BOOKING_ID = "55555555-5555-4555-8555-555555555555";
const PROVIDER_ID = "66666666-6666-4666-8666-666666666666";

const BASE_NOW = new Date("2027-01-12T09:00:00.000Z");
const PAST_SLOT_START = new Date("2027-01-10T09:00:00.000Z");
const PAST_SLOT_END = new Date("2027-01-10T10:00:00.000Z");

function makeBookingSummaryRow(
  overrides: Partial<BookingSummaryRow> = {},
): BookingSummaryRow {
  return {
    id: BOOKING_ID,
    customerId: CUSTOMER_ID,
    scheduleId: SCHEDULE_ID,
    processedById: null,
    cancelledById: null,
    quantity: 2,
    isExclusive: false,
    reservedSeats: 2,
    status: BookingStatus.PENDING,
    unitPrice: 150_000,
    totalPrice: 300_000n,
    cancellationFee: 0n,
    bookedAt: new Date("2027-01-08T09:00:00.000Z"),
    cancelledAt: null,
    createdAt: new Date("2027-01-08T09:00:00.000Z"),
    updatedAt: BASE_NOW,
    customer: {
      id: CUSTOMER_ID,
      email: "customer@booking.local",
      fullName: "Nguyen Van A",
    },
    schedule: {
      id: SCHEDULE_ID,
      serviceUnitId: SERVICE_UNIT_ID,
      serviceId: SERVICE_ID,
      startTime: PAST_SLOT_START,
      endTime: PAST_SLOT_END,
      capacity: 10,
      bookedCount: 4,
      isActive: false,
      serviceUnit: {
        id: SERVICE_UNIT_ID,
        name: "Default",
        isActive: false,
      },
      service: {
        id: SERVICE_ID,
        name: "Morning Strength",
        durationMinutes: 60,
        price: 150_000,
        bookingMode: BookingMode.SHARED_ONLY,
        isActive: false,
        provider: {
          id: PROVIDER_ID,
          name: "Central Pavilion",
          isActive: false,
        },
        category: {
          id: "77777777-7777-4777-8777-777777777777",
          name: "Fitness",
          slug: "fitness",
          isActive: false,
        },
      },
    },
    ...overrides,
  };
}

function createMockPrisma(): MockManageBookingsPrisma {
  const mock: MockManageBookingsPrisma = {
    schedule: {
      findUnique: jest.fn(async () => null),
      update: jest.fn(async () => ({})),
    },
    booking: {
      create: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
    $queryRaw: jest.fn(async () => [{ id: SCHEDULE_ID }]),
    $transaction: jest.fn(async (fn) => fn(mock)),
  };
  return mock;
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

describe("BookingsService (Staff Queue & Lifecycle)", () => {
  let mockPrisma: MockManageBookingsPrisma;
  let service: BookingsService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE_NOW);
    mockPrisma = createMockPrisma();
    service = new BookingsService(mockPrisma as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("listManage", () => {
    it("rejects inverted from > to and malformed timestamps without querying DB", async () => {
      await expectHttpErrorCode(
        service.listManage({
          page: 1,
          limit: 10,
          from: "2027-01-12T00:00:00.000Z",
          to: "2027-01-10T00:00:00.000Z",
        }),
        BadRequestException,
        "INVALID_TIME_RANGE",
      );

      await expectHttpErrorCode(
        service.listManage({
          page: 1,
          limit: 10,
          from: "not-a-timestamp",
        }),
        BadRequestException,
        "INVALID_TIMESTAMP",
      );

      expect(mockPrisma.booking.findMany).not.toHaveBeenCalled();
    });

    it("filters by all staff criteria with normalized lowercase UUIDs and paginates", async () => {
      mockPrisma.booking.findMany.mockResolvedValueOnce([
        makeBookingSummaryRow(),
      ]);
      mockPrisma.booking.count.mockResolvedValueOnce(21);

      const from = "2027-01-01T00:00:00.000Z";
      const to = "2027-01-31T23:59:59.999Z";
      const result = await service.listManage({
        page: 2,
        limit: 10,
        status: BookingStatus.PENDING,
        customerId: CUSTOMER_ID.toUpperCase(),
        scheduleId: SCHEDULE_ID.toUpperCase(),
        serviceId: SERVICE_ID.toUpperCase(),
        serviceUnitId: SERVICE_UNIT_ID.toUpperCase(),
        providerId: PROVIDER_ID.toUpperCase(),
        from,
        to,
      });

      const expectedWhere = {
        status: BookingStatus.PENDING,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
        bookedAt: {
          gte: new Date(from),
          lte: new Date(to),
        },
        schedule: {
          serviceId: SERVICE_ID,
          serviceUnitId: SERVICE_UNIT_ID,
          service: {
            providerId: PROVIDER_ID,
          },
        },
      };

      expect(mockPrisma.booking.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        select: BOOKING_SUMMARY_SELECT,
        orderBy: [{ bookedAt: "desc" }, { id: "asc" }],
        skip: 10,
        take: 10,
      });
      expect(mockPrisma.booking.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].totalPrice).toBe(300_000);
      expect(result.meta).toEqual({
        total: 21,
        page: 2,
        limit: 10,
        totalPages: 3,
      });
    });

    it("omits empty filter clauses and handles serviceId-only, serviceUnitId-only, or providerId-only filters", async () => {
      mockPrisma.booking.findMany.mockResolvedValue([]);
      mockPrisma.booking.count.mockResolvedValue(0);

      await service.listManage({ page: 1, limit: 10 });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: {} }),
      );

      await service.listManage({
        page: 1,
        limit: 10,
        serviceId: SERVICE_ID.toUpperCase(),
      });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { schedule: { serviceId: SERVICE_ID } },
        }),
      );

      await service.listManage({
        page: 1,
        limit: 10,
        serviceUnitId: SERVICE_UNIT_ID.toUpperCase(),
      });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          where: { schedule: { serviceUnitId: SERVICE_UNIT_ID } },
        }),
      );

      await service.listManage({
        page: 1,
        limit: 10,
        providerId: PROVIDER_ID.toUpperCase(),
      });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        4,
        expect.objectContaining({
          where: { schedule: { service: { providerId: PROVIDER_ID } } },
        }),
      );
    });
  });

  describe("findManageById", () => {
    it("fetches any booking by lowercase ID and throws 404 BOOKING_NOT_FOUND when missing", async () => {
      mockPrisma.booking.findUnique.mockResolvedValueOnce(
        makeBookingSummaryRow(),
      );

      const found = await service.findManageById(BOOKING_ID.toUpperCase());
      expect(mockPrisma.booking.findUnique).toHaveBeenCalledWith({
        where: { id: BOOKING_ID },
        select: BOOKING_SUMMARY_SELECT,
      });
      expect(found.id).toBe(BOOKING_ID);

      mockPrisma.booking.findUnique.mockResolvedValueOnce(null);
      await expectHttpErrorCode(
        service.findManageById(BOOKING_ID),
        NotFoundException,
        "BOOKING_NOT_FOUND",
      );
    });
  });

  describe("staff transitions", () => {
    it("throws 404 BOOKING_NOT_FOUND before locking or after lock if booking disappears", async () => {
      for (const invoke of [
        () => service.confirmByStaff(BOOKING_ID, STAFF_ID),
        () => service.rejectByStaff(BOOKING_ID, STAFF_ID),
        () => service.completeByStaff(BOOKING_ID, STAFF_ID),
        () => service.cancelByStaff(BOOKING_ID, STAFF_ID),
      ]) {
        mockPrisma.booking.findUnique.mockResolvedValueOnce(null);
        await expectHttpErrorCode(
          invoke(),
          NotFoundException,
          "BOOKING_NOT_FOUND",
        );
      }
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();

      mockPrisma.booking.findUnique
        .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
        .mockResolvedValueOnce(null);
      await expectHttpErrorCode(
        service.confirmByStaff(BOOKING_ID, STAFF_ID),
        NotFoundException,
        "BOOKING_NOT_FOUND",
      );
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.update).not.toHaveBeenCalled();
    });

    it("confirmByStaff locks schedule first, confirms PENDING without wall-clock or active gates, and rejects other statuses", async () => {
      mockPrisma.booking.findUnique
        .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
        .mockResolvedValueOnce({
          id: BOOKING_ID,
          status: BookingStatus.PENDING,
          reservedSeats: 2,
        });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CONFIRMED,
          processedById: STAFF_ID,
        }),
      );

      const confirmed = await service.confirmByStaff(
        BOOKING_ID.toUpperCase(),
        STAFF_ID.toUpperCase(),
      );

      const lockOrder = mockPrisma.$queryRaw.mock.invocationCallOrder[0];
      const rereadOrder =
        mockPrisma.booking.findUnique.mock.invocationCallOrder[1];
      const updateOrder = mockPrisma.booking.update.mock.invocationCallOrder[0];
      expect(lockOrder).toBeLessThan(rereadOrder);
      expect(rereadOrder).toBeLessThan(updateOrder);

      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.update).toHaveBeenCalledWith({
        where: { id: BOOKING_ID },
        data: {
          status: BookingStatus.CONFIRMED,
          processedById: STAFF_ID,
        },
        select: BOOKING_SUMMARY_SELECT,
      });
      expect(confirmed.status).toBe(BookingStatus.CONFIRMED);
      expect(confirmed.processedById).toBe(STAFF_ID);
      expect(confirmed.schedule.isActive).toBe(false);

      for (const disallowed of [
        BookingStatus.CONFIRMED,
        BookingStatus.REJECTED,
        BookingStatus.CANCELLED,
        BookingStatus.COMPLETED,
      ]) {
        mockPrisma.booking.findUnique
          .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
          .mockResolvedValueOnce({
            id: BOOKING_ID,
            status: disallowed,
            reservedSeats: 2,
          });
        await expectHttpErrorCode(
          service.confirmByStaff(BOOKING_ID, STAFF_ID),
          ConflictException,
          "INVALID_BOOKING_TRANSITION",
        );
      }
    });

    it("rejectByStaff releases reservedSeats on PENDING -> REJECTED and rejects non-PENDING", async () => {
      mockPrisma.booking.findUnique
        .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
        .mockResolvedValueOnce({
          id: BOOKING_ID,
          status: BookingStatus.PENDING,
          reservedSeats: 4,
        });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.REJECTED,
          processedById: STAFF_ID,
          reservedSeats: 4,
        }),
      );

      const rejected = await service.rejectByStaff(BOOKING_ID, STAFF_ID);

      const lockOrder = mockPrisma.$queryRaw.mock.invocationCallOrder[0];
      const rereadOrder =
        mockPrisma.booking.findUnique.mock.invocationCallOrder[1];
      const scheduleUpdateOrder =
        mockPrisma.schedule.update.mock.invocationCallOrder[0];
      const bookingUpdateOrder =
        mockPrisma.booking.update.mock.invocationCallOrder[0];

      expect(lockOrder).toBeLessThan(rereadOrder);
      expect(rereadOrder).toBeLessThan(scheduleUpdateOrder);
      expect(scheduleUpdateOrder).toBeLessThan(bookingUpdateOrder);

      expect(mockPrisma.schedule.update).toHaveBeenCalledWith({
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { decrement: 4 } },
      });
      expect(mockPrisma.booking.update).toHaveBeenCalledWith({
        where: { id: BOOKING_ID },
        data: {
          status: BookingStatus.REJECTED,
          processedById: STAFF_ID,
        },
        select: BOOKING_SUMMARY_SELECT,
      });
      expect(rejected.status).toBe(BookingStatus.REJECTED);
      expect(rejected.cancellationFee).toBe(0);

      for (const disallowed of [
        BookingStatus.CONFIRMED,
        BookingStatus.REJECTED,
        BookingStatus.CANCELLED,
        BookingStatus.COMPLETED,
      ]) {
        mockPrisma.booking.findUnique
          .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
          .mockResolvedValueOnce({
            id: BOOKING_ID,
            status: disallowed,
            reservedSeats: 4,
          });
        await expectHttpErrorCode(
          service.rejectByStaff(BOOKING_ID, STAFF_ID),
          ConflictException,
          "INVALID_BOOKING_TRANSITION",
        );
      }
    });

    it("completeByStaff transitions CONFIRMED -> COMPLETED without releasing seats and rejects other statuses", async () => {
      mockPrisma.booking.findUnique
        .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
        .mockResolvedValueOnce({
          id: BOOKING_ID,
          status: BookingStatus.CONFIRMED,
          reservedSeats: 2,
        });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.COMPLETED,
          processedById: OTHER_STAFF_ID,
        }),
      );

      const completed = await service.completeByStaff(
        BOOKING_ID,
        OTHER_STAFF_ID,
      );

      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.update).toHaveBeenCalledWith({
        where: { id: BOOKING_ID },
        data: {
          status: BookingStatus.COMPLETED,
          processedById: OTHER_STAFF_ID,
        },
        select: BOOKING_SUMMARY_SELECT,
      });
      expect(completed.status).toBe(BookingStatus.COMPLETED);
      expect(completed.processedById).toBe(OTHER_STAFF_ID);

      for (const disallowed of [
        BookingStatus.PENDING,
        BookingStatus.REJECTED,
        BookingStatus.CANCELLED,
        BookingStatus.COMPLETED,
      ]) {
        mockPrisma.booking.findUnique
          .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
          .mockResolvedValueOnce({
            id: BOOKING_ID,
            status: disallowed,
            reservedSeats: 2,
          });
        await expectHttpErrorCode(
          service.completeByStaff(BOOKING_ID, STAFF_ID),
          ConflictException,
          "INVALID_BOOKING_TRANSITION",
        );
      }
    });

    it("cancelByStaff cancels PENDING or CONFIRMED with 0% fee, releases seats, preserves processedById, and rejects terminal states", async () => {
      mockPrisma.booking.findUnique
        .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
        .mockResolvedValueOnce({
          id: BOOKING_ID,
          status: BookingStatus.PENDING,
          reservedSeats: 2,
        });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CANCELLED,
          processedById: null,
          cancelledById: STAFF_ID,
          cancelledAt: BASE_NOW,
          cancellationFee: 0n,
        }),
      );

      const cancelledPending = await service.cancelByStaff(
        BOOKING_ID,
        STAFF_ID.toUpperCase(),
      );
      const firstUpdateData = (
        mockPrisma.booking.update.mock.calls[0][0] as {
          data: Record<string, unknown>;
        }
      ).data;
      expect(firstUpdateData).toEqual({
        status: BookingStatus.CANCELLED,
        cancellationFee: 0n,
        cancelledById: STAFF_ID,
        cancelledAt: BASE_NOW,
      });
      expect("processedById" in firstUpdateData).toBe(false);
      expect(cancelledPending.processedById).toBeNull();
      expect(cancelledPending.cancellationFee).toBe(0);

      mockPrisma.booking.findUnique
        .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
        .mockResolvedValueOnce({
          id: BOOKING_ID,
          status: BookingStatus.CONFIRMED,
          reservedSeats: 3,
        });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CANCELLED,
          processedById: OTHER_STAFF_ID,
          cancelledById: STAFF_ID,
          cancelledAt: BASE_NOW,
          cancellationFee: 0n,
          reservedSeats: 3,
        }),
      );

      const cancelledConfirmed = await service.cancelByStaff(
        BOOKING_ID,
        STAFF_ID,
      );
      expect(mockPrisma.schedule.update).toHaveBeenNthCalledWith(2, {
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { decrement: 3 } },
      });
      const secondUpdateData = (
        mockPrisma.booking.update.mock.calls[1][0] as {
          data: Record<string, unknown>;
        }
      ).data;
      expect(secondUpdateData).toEqual({
        status: BookingStatus.CANCELLED,
        cancellationFee: 0n,
        cancelledById: STAFF_ID,
        cancelledAt: BASE_NOW,
      });
      expect("processedById" in secondUpdateData).toBe(false);
      expect(cancelledConfirmed.processedById).toBe(OTHER_STAFF_ID);
      expect(cancelledConfirmed.cancelledById).toBe(STAFF_ID);
      expect(cancelledConfirmed.cancellationFee).toBe(0);

      for (const terminal of [
        BookingStatus.REJECTED,
        BookingStatus.CANCELLED,
        BookingStatus.COMPLETED,
      ]) {
        mockPrisma.booking.findUnique
          .mockResolvedValueOnce({ id: BOOKING_ID, scheduleId: SCHEDULE_ID })
          .mockResolvedValueOnce({
            id: BOOKING_ID,
            status: terminal,
            reservedSeats: 2,
          });
        await expectHttpErrorCode(
          service.cancelByStaff(BOOKING_ID, STAFF_ID),
          ConflictException,
          "INVALID_BOOKING_TRANSITION",
        );
      }
    });
  });
});
