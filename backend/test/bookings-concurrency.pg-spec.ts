import { ConflictException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { BookingMode, BookingStatus, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { BookingsService } from "../src/modules/bookings/bookings.service";
import {
  assertAllRejectedWithCode,
  assertScheduleSeatInvariant,
  cleanBookingsDatabase,
  createPgUsers,
  expectConflictCode,
  INT4_MAX,
  partitionOutcomes,
  seedPgServiceAndSlot,
} from "./helpers/pg-bookings.helper";

describe("PostgreSQL Bookings Concurrency & READ COMMITTED Races", () => {
  let moduleRef: TestingModule | undefined;
  let prisma: PrismaService;
  let bookingsService: BookingsService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash("StrongPassword1!", 10);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService);
    bookingsService = moduleRef.get(BookingsService);
  });

  beforeEach(async () => {
    await cleanBookingsDatabase(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanBookingsDatabase(prisma);
    }
    await moduleRef?.close();
  });

  it("prevents overbooking on 10 parallel 1-seat requests for a capacity=5 shared slot", async () => {
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.SHARED_ONLY,
      price: 150_000,
      capacity: 5,
      startOffsetHours: 48,
    });
    const customers = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      10,
    );

    const outcomes = await Promise.allSettled(
      customers.map((customer) =>
        bookingsService.create(customer.id, {
          scheduleId: slot.id,
          quantity: 1,
        }),
      ),
    );

    const { rejected } = partitionOutcomes(outcomes, 5, 5);
    assertAllRejectedWithCode(rejected, "INSUFFICIENT_CAPACITY");
    await assertScheduleSeatInvariant(prisma, slot.id, 5);
  });

  it("prevents overbooking on parallel multi-seat requests and enforces remaining capacity", async () => {
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.SHARED_ONLY,
      price: 180_000,
      capacity: 5,
      startOffsetHours: 48,
    });
    const customers = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      7,
    );

    const outcomes = await Promise.allSettled(
      customers.slice(0, 5).map((customer) =>
        bookingsService.create(customer.id, {
          scheduleId: slot.id,
          quantity: 2,
        }),
      ),
    );

    const { rejected } = partitionOutcomes(outcomes, 2, 3);
    assertAllRejectedWithCode(rejected, "INSUFFICIENT_CAPACITY");
    await assertScheduleSeatInvariant(prisma, slot.id, 4);

    // Racing 2 seats vs 1 seat on the single remaining seat: only the 1-seat request succeeds
    const followUp = await Promise.allSettled([
      bookingsService.create(customers[5].id, {
        scheduleId: slot.id,
        quantity: 2,
      }),
      bookingsService.create(customers[6].id, {
        scheduleId: slot.id,
        quantity: 1,
      }),
    ]);

    expect(followUp[0].status).toBe("rejected");
    expectConflictCode(
      (followUp[0] as PromiseRejectedResult).reason,
      "INSUFFICIENT_CAPACITY",
    );
    expect(followUp[1].status).toBe("fulfilled");
    await assertScheduleSeatInvariant(prisma, slot.id, 5);
  });

  it("serializes parallel EXCLUSIVE_ONLY and BOTH exclusive buyout races including BigInt totals exceeding INT4 max", async () => {
    const customers = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      5,
    );

    // 1. EXCLUSIVE_ONLY flat unitPrice race
    const exclusiveOnly = await seedPgServiceAndSlot(prisma, {
      slugSuffix: "excl-only",
      bookingMode: BookingMode.EXCLUSIVE_ONLY,
      price: 420_000,
      capacity: 4,
      startOffsetHours: 48,
    });

    const exclOutcomes = await Promise.allSettled(
      customers.map((customer) =>
        bookingsService.create(customer.id, {
          scheduleId: exclusiveOnly.slot.id,
          quantity: 2,
        }),
      ),
    );

    const { fulfilled: exclFulfilled, rejected: exclRejected } =
      partitionOutcomes(exclOutcomes, 1, 4);
    expect(exclFulfilled[0].value).toMatchObject({
      isExclusive: true,
      reservedSeats: 4,
      unitPrice: 420_000,
      totalPrice: 420_000,
    });
    assertAllRejectedWithCode(exclRejected, "SLOT_NOT_EMPTY");
    await assertScheduleSeatInvariant(prisma, exclusiveOnly.slot.id, 4);

    // 2. BOTH exclusive buyout race with total_price = 600_000_000 * 4 = 2_400_000_000 (> INT4 max)
    const bothBuyout = await seedPgServiceAndSlot(prisma, {
      slugSuffix: "both-buyout",
      bookingMode: BookingMode.BOTH,
      price: 600_000_000,
      capacity: 4,
      startOffsetHours: 48,
    });

    const buyoutOutcomes = await Promise.allSettled(
      customers.map((customer) =>
        bookingsService.create(customer.id, {
          scheduleId: bothBuyout.slot.id,
          quantity: 4,
          isExclusive: true,
        }),
      ),
    );

    const { fulfilled: buyoutFulfilled, rejected: buyoutRejected } =
      partitionOutcomes(buyoutOutcomes, 1, 4);
    expect(buyoutFulfilled[0].value.totalPrice).toBe(2_400_000_000);
    expect(buyoutFulfilled[0].value.totalPrice).toBeGreaterThan(INT4_MAX);
    expect(buyoutFulfilled[0].value.reservedSeats).toBe(4);
    assertAllRejectedWithCode(buyoutRejected, "SLOT_NOT_EMPTY");

    const persistedBuyout = await prisma.booking.findUniqueOrThrow({
      where: { id: buyoutFulfilled[0].value.id },
    });
    expect(persistedBuyout.totalPrice).toBe(2_400_000_000n);
    await assertScheduleSeatInvariant(prisma, bothBuyout.slot.id, 4);

    // 3. BOTH mixed race: 1 shared vs 4 exclusive requests on the same empty slot
    const mixedSlot = await seedPgServiceAndSlot(prisma, {
      slugSuffix: "both-mixed",
      bookingMode: BookingMode.BOTH,
      price: 250_000,
      capacity: 4,
      startOffsetHours: 48,
    });

    const mixedOutcomes = await Promise.allSettled([
      bookingsService.create(customers[0].id, {
        scheduleId: mixedSlot.slot.id,
        quantity: 1,
        isExclusive: false,
      }),
      ...customers.slice(1).map((customer) =>
        bookingsService.create(customer.id, {
          scheduleId: mixedSlot.slot.id,
          quantity: 1,
          isExclusive: true,
        }),
      ),
    ]);

    for (const outcome of mixedOutcomes) {
      if (outcome.status === "rejected") {
        expect(outcome.reason).toBeInstanceOf(ConflictException);
      }
    }
    const mixedFulfilled = mixedOutcomes.filter(
      (r) => r.status === "fulfilled",
    );
    expect(mixedFulfilled).toHaveLength(1);
    await assertScheduleSeatInvariant(
      prisma,
      mixedSlot.slot.id,
      mixedFulfilled[0].value.reservedSeats,
    );
  });

  it("serializes concurrent cancelMine vs confirmByStaff READ COMMITTED races without 500 failures or seat drift", async () => {
    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const [staff] = await createPgUsers(prisma, passwordHash, Role.STAFF, 1);
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.SHARED_ONLY,
      price: 150_001,
      capacity: 6,
      startOffsetHours: 12,
    });

    for (let round = 0; round < 6; round++) {
      const created = await bookingsService.create(customer.id, {
        scheduleId: slot.id,
        quantity: 1,
      });

      const [cancelOutcome, confirmOutcome] =
        round % 2 === 0
          ? await Promise.allSettled([
              bookingsService.cancelMine(customer.id, created.id),
              bookingsService.confirmByStaff(created.id, staff.id),
            ])
          : await (async () => {
              const [confirmRes, cancelRes] = await Promise.allSettled([
                bookingsService.confirmByStaff(created.id, staff.id),
                bookingsService.cancelMine(customer.id, created.id),
              ]);
              return [cancelRes, confirmRes] as const;
            })();

      expect(cancelOutcome.status).toBe("fulfilled");
      const persisted = await prisma.booking.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(persisted.status).toBe(BookingStatus.CANCELLED);
      expect(persisted.cancelledById).toBe(customer.id);
      expect(persisted.cancelledAt).not.toBeNull();

      if (confirmOutcome.status === "rejected") {
        expectConflictCode(confirmOutcome.reason, "INVALID_BOOKING_TRANSITION");
        expect(persisted.processedById).toBeNull();
        expect(persisted.cancellationFee).toBe(0n);
      } else {
        expect(persisted.processedById).toBe(staff.id);
        expect(persisted.cancellationFee).toBe(75_001n);
      }

      await assertScheduleSeatInvariant(prisma, slot.id, 0);
    }
  });

  it("serializes concurrent rejectByStaff vs confirmByStaff READ COMMITTED races with exactly one winner", async () => {
    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const [staff] = await createPgUsers(prisma, passwordHash, Role.STAFF, 1);
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.SHARED_ONLY,
      price: 150_000,
      capacity: 6,
      startOffsetHours: 24,
    });

    for (let round = 0; round < 5; round++) {
      const created = await bookingsService.create(customer.id, {
        scheduleId: slot.id,
        quantity: 1,
      });

      const results = await Promise.allSettled(
        round % 2 === 0
          ? [
              bookingsService.rejectByStaff(created.id, staff.id),
              bookingsService.confirmByStaff(created.id, staff.id),
            ]
          : [
              bookingsService.confirmByStaff(created.id, staff.id),
              bookingsService.rejectByStaff(created.id, staff.id),
            ],
      );

      const { fulfilled, rejected } = partitionOutcomes(results, 1, 1);
      assertAllRejectedWithCode(rejected, "INVALID_BOOKING_TRANSITION");

      if (fulfilled[0].value.status === BookingStatus.CONFIRMED) {
        await assertScheduleSeatInvariant(prisma, slot.id, 1);
        await bookingsService.cancelByStaff(created.id, staff.id);
      }
      await assertScheduleSeatInvariant(prisma, slot.id, 0);
    }
  });

  it("serializes concurrent double cancelMine READ COMMITTED races with exactly one winner", async () => {
    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.SHARED_ONLY,
      price: 150_000,
      capacity: 6,
      startOffsetHours: 24,
    });

    for (let round = 0; round < 5; round++) {
      const created = await bookingsService.create(customer.id, {
        scheduleId: slot.id,
        quantity: 2,
      });

      const results = await Promise.allSettled([
        bookingsService.cancelMine(customer.id, created.id),
        bookingsService.cancelMine(customer.id, created.id),
      ]);

      const { rejected } = partitionOutcomes(results, 1, 1);
      assertAllRejectedWithCode(rejected, "INVALID_BOOKING_TRANSITION");
      await assertScheduleSeatInvariant(prisma, slot.id, 0);
    }
  });

  it("serializes concurrent opposing-order [B, A] vs [A, B] batch bookings without deadlocks or invariant drift", async () => {
    const customers = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      8,
    );
    const seededA = await seedPgServiceAndSlot(prisma, {
      slugSuffix: "batch-a",
      bookingMode: BookingMode.SHARED_ONLY,
      price: 150_000,
      capacity: 4,
      startOffsetHours: 48,
    });
    const seededB = await seedPgServiceAndSlot(prisma, {
      slugSuffix: "batch-b",
      bookingMode: BookingMode.SHARED_ONLY,
      price: 200_000,
      capacity: 4,
      startOffsetHours: 48,
    });

    const [slotSmall, slotLarge] =
      seededA.slot.id.localeCompare(seededB.slot.id) < 0
        ? [seededA.slot, seededB.slot]
        : [seededB.slot, seededA.slot];

    const outcomes = await Promise.allSettled(
      customers.map((customer, idx) =>
        bookingsService.createBatch(customer.id, {
          items:
            idx % 2 === 0
              ? [
                  { scheduleId: slotLarge.id, quantity: 1 },
                  { scheduleId: slotSmall.id, quantity: 1 },
                ]
              : [
                  { scheduleId: slotSmall.id, quantity: 1 },
                  { scheduleId: slotLarge.id, quantity: 1 },
                ],
        }),
      ),
    );

    const { fulfilled, rejected } = partitionOutcomes(outcomes, 4, 4);
    assertAllRejectedWithCode(rejected, "INSUFFICIENT_CAPACITY");

    for (let i = 0; i < fulfilled.length; i++) {
      expect(fulfilled[i].value.totalAmount).toBe(350_000);
      expect(fulfilled[i].value.bookings).toHaveLength(2);
    }

    await assertScheduleSeatInvariant(prisma, slotSmall.id, 4);
    await assertScheduleSeatInvariant(prisma, slotLarge.id, 4);
  });

  it("rolls back the entire batch transaction when the 2nd item fails capacity or exclusivity checks", async () => {
    const [customer1, customer2] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      2,
    );
    const slot1 = (
      await seedPgServiceAndSlot(prisma, {
        slugSuffix: "rollback-1",
        bookingMode: BookingMode.SHARED_ONLY,
        price: 150_000,
        capacity: 5,
        startOffsetHours: 48,
      })
    ).slot;
    const slot2 = (
      await seedPgServiceAndSlot(prisma, {
        slugSuffix: "rollback-2",
        bookingMode: BookingMode.BOTH,
        price: 250_000,
        capacity: 3,
        startOffsetHours: 48,
      })
    ).slot;

    // 1. Capacity overflow on 2nd item rolls back 1st item's bookedCount
    await expect(
      bookingsService.createBatch(customer1.id, {
        items: [
          { scheduleId: slot1.id, quantity: 2 },
          { scheduleId: slot2.id, quantity: 4 },
        ],
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: "INSUFFICIENT_CAPACITY" },
    });

    await assertScheduleSeatInvariant(prisma, slot1.id, 0);
    await assertScheduleSeatInvariant(prisma, slot2.id, 0);
    expect(
      await prisma.booking.count({ where: { scheduleId: slot1.id } }),
    ).toBe(0);

    // 2. Exclusivity conflict (SLOT_NOT_EMPTY) on 2nd item rolls back 1st item
    await bookingsService.create(customer2.id, {
      scheduleId: slot2.id,
      quantity: 1,
      isExclusive: false,
    });

    await expect(
      bookingsService.createBatch(customer1.id, {
        items: [
          { scheduleId: slot1.id, quantity: 3 },
          { scheduleId: slot2.id, quantity: 1, isExclusive: true },
        ],
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: "SLOT_NOT_EMPTY" },
    });

    await assertScheduleSeatInvariant(prisma, slot1.id, 0);
    await assertScheduleSeatInvariant(prisma, slot2.id, 1);
    expect(
      await prisma.booking.count({ where: { scheduleId: slot1.id } }),
    ).toBe(0);
  });
});
