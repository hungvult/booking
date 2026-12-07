import { BookingMode, BookingStatus, PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcrypt";

const BCRYPT_SALT_ROUNDS = 10;

interface SeedUserSpec {
  email: string;
  password: string;
  fullName: string;
  role: Role;
}

interface SeedCategorySpec {
  name: string;
  slug: string;
}

interface SeedProviderSpec {
  name: string;
  address: string;
  phone: string;
}

interface SeedServiceSpec {
  providerName: string;
  categorySlug: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: number;
  capacity: number;
  bookingMode: BookingMode;
}

interface SeedServiceUnitSpec {
  providerName: string;
  serviceName: string;
  name: string;
}

interface SeedScheduleSpec {
  id: string;
  providerName: string;
  serviceName: string;
  unitName: string;
  offsetHours: number;
  capacity?: number;
}

interface SeedBookingSpec {
  id: string;
  scheduleId: string;
  quantity: number;
  isExclusive: boolean;
  status: BookingStatus;
}

const SEED_CATEGORIES: readonly SeedCategorySpec[] = [
  { name: "Fitness & Training", slug: "fitness-training" },
  { name: "Wellness & Spa", slug: "wellness-spa" },
  { name: "Private Courts & Studios", slug: "private-courts-studios" },
];

const SEED_PROVIDERS: readonly SeedProviderSpec[] = [
  {
    name: "Central Fitness Pavilion",
    address: "12 Nguyen Hue, District 1, HCMC",
    phone: "+84 28 3821 0100",
  },
  {
    name: "Serenity Botanical Spa",
    address: "45 Le Loi, District 1, HCMC",
    phone: "+84 28 3821 0200",
  },
  {
    name: "Metro Court Club",
    address: "88 Vo Van Tan, District 3, HCMC",
    phone: "+84 28 3821 0300",
  },
];

const SEED_SERVICES: readonly SeedServiceSpec[] = [
  {
    providerName: "Central Fitness Pavilion",
    categorySlug: "fitness-training",
    name: "Morning Strength & Mobility Session",
    description:
      "Coach-led small-group barbell, kettlebell, and mobility circuit.",
    durationMinutes: 60,
    price: 150000,
    capacity: 12,
    bookingMode: BookingMode.SHARED_ONLY,
  },
  {
    providerName: "Central Fitness Pavilion",
    categorySlug: "fitness-training",
    name: "Guided Reformer Pilates Class",
    description:
      "Core alignment and controlled resistance training on studio reformers.",
    durationMinutes: 50,
    price: 220000,
    capacity: 8,
    bookingMode: BookingMode.SHARED_ONLY,
  },
  {
    providerName: "Serenity Botanical Spa",
    categorySlug: "wellness-spa",
    name: "Thermal Herbal Suite",
    description:
      "Four-bed botanical steam and aromatherapy suite supporting shared seats or private buyout.",
    durationMinutes: 60,
    price: 250000,
    capacity: 4,
    bookingMode: BookingMode.BOTH,
  },
  {
    providerName: "Serenity Botanical Spa",
    categorySlug: "wellness-spa",
    name: "Ice Bath & Compression Recovery",
    description:
      "Guided contrast cold-plunge and pneumatic compression recovery pod.",
    durationMinutes: 45,
    price: 300000,
    capacity: 2,
    bookingMode: BookingMode.BOTH,
  },
  {
    providerName: "Metro Court Club",
    categorySlug: "private-courts-studios",
    name: "Private Indoor Court Reservation",
    description:
      "Dedicated indoor badminton and multi-sport court reserved exclusively per group.",
    durationMinutes: 90,
    price: 420000,
    capacity: 4,
    bookingMode: BookingMode.EXCLUSIVE_ONLY,
  },
  {
    providerName: "Metro Court Club",
    categorySlug: "private-courts-studios",
    name: "Pickleball Court Reservation",
    description:
      "Tournament-grade indoor pickleball court reserved exclusively per session.",
    durationMinutes: 60,
    price: 280000,
    capacity: 4,
    bookingMode: BookingMode.EXCLUSIVE_ONLY,
  },
];

const SEED_SERVICE_UNITS: readonly SeedServiceUnitSpec[] = [
  {
    providerName: "Central Fitness Pavilion",
    serviceName: "Morning Strength & Mobility Session",
    name: "Main Studio",
  },
  {
    providerName: "Central Fitness Pavilion",
    serviceName: "Guided Reformer Pilates Class",
    name: "Main Studio",
  },
  {
    providerName: "Serenity Botanical Spa",
    serviceName: "Thermal Herbal Suite",
    name: "Suite 1",
  },
  {
    providerName: "Serenity Botanical Spa",
    serviceName: "Thermal Herbal Suite",
    name: "Suite 2",
  },
  {
    providerName: "Serenity Botanical Spa",
    serviceName: "Ice Bath & Compression Recovery",
    name: "Pod 1",
  },
  {
    providerName: "Serenity Botanical Spa",
    serviceName: "Ice Bath & Compression Recovery",
    name: "Pod 2",
  },
  {
    providerName: "Metro Court Club",
    serviceName: "Private Indoor Court Reservation",
    name: "Court 1",
  },
  {
    providerName: "Metro Court Club",
    serviceName: "Private Indoor Court Reservation",
    name: "Court 2",
  },
  {
    providerName: "Metro Court Club",
    serviceName: "Pickleball Court Reservation",
    name: "Court A",
  },
  {
    providerName: "Metro Court Club",
    serviceName: "Pickleball Court Reservation",
    name: "Court B",
  },
];

const SEED_SCHEDULES: readonly SeedScheduleSpec[] = [
  {
    id: "10000000-0000-4000-8000-000000000101",
    providerName: "Central Fitness Pavilion",
    serviceName: "Morning Strength & Mobility Session",
    unitName: "Main Studio",
    offsetHours: 12,
  },
  {
    id: "10000000-0000-4000-8000-000000000102",
    providerName: "Central Fitness Pavilion",
    serviceName: "Morning Strength & Mobility Session",
    unitName: "Main Studio",
    offsetHours: 30,
  },
  {
    id: "10000000-0000-4000-8000-000000000103",
    providerName: "Central Fitness Pavilion",
    serviceName: "Guided Reformer Pilates Class",
    unitName: "Main Studio",
    offsetHours: 28,
  },
  {
    id: "10000000-0000-4000-8000-000000000104",
    providerName: "Serenity Botanical Spa",
    serviceName: "Thermal Herbal Suite",
    unitName: "Suite 1",
    offsetHours: 10,
  },
  {
    id: "10000000-0000-4000-8000-000000000108",
    providerName: "Serenity Botanical Spa",
    serviceName: "Thermal Herbal Suite",
    unitName: "Suite 2",
    offsetHours: 10,
  },
  {
    id: "10000000-0000-4000-8000-000000000105",
    providerName: "Serenity Botanical Spa",
    serviceName: "Thermal Herbal Suite",
    unitName: "Suite 1",
    offsetHours: 36,
  },
  {
    id: "10000000-0000-4000-8000-000000000109",
    providerName: "Serenity Botanical Spa",
    serviceName: "Ice Bath & Compression Recovery",
    unitName: "Pod 1",
    offsetHours: 14,
  },
  {
    id: "10000000-0000-4000-8000-000000000110",
    providerName: "Serenity Botanical Spa",
    serviceName: "Ice Bath & Compression Recovery",
    unitName: "Pod 2",
    offsetHours: 14,
  },
  {
    id: "10000000-0000-4000-8000-000000000106",
    providerName: "Metro Court Club",
    serviceName: "Private Indoor Court Reservation",
    unitName: "Court 1",
    offsetHours: 26,
  },
  {
    id: "10000000-0000-4000-8000-000000000111",
    providerName: "Metro Court Club",
    serviceName: "Private Indoor Court Reservation",
    unitName: "Court 2",
    offsetHours: 26,
  },
  {
    id: "10000000-0000-4000-8000-000000000107",
    providerName: "Metro Court Club",
    serviceName: "Private Indoor Court Reservation",
    unitName: "Court 1",
    offsetHours: 50,
  },
  {
    id: "10000000-0000-4000-8000-000000000112",
    providerName: "Metro Court Club",
    serviceName: "Pickleball Court Reservation",
    unitName: "Court A",
    offsetHours: 18,
  },
  {
    id: "10000000-0000-4000-8000-000000000113",
    providerName: "Metro Court Club",
    serviceName: "Pickleball Court Reservation",
    unitName: "Court B",
    offsetHours: 18,
  },
];

const SEED_BOOKINGS: readonly SeedBookingSpec[] = [
  {
    id: "20000000-0000-4000-8000-000000000201",
    scheduleId: "10000000-0000-4000-8000-000000000101",
    quantity: 2,
    isExclusive: false,
    status: BookingStatus.PENDING,
  },
  {
    id: "20000000-0000-4000-8000-000000000202",
    scheduleId: "10000000-0000-4000-8000-000000000106",
    quantity: 1,
    isExclusive: true,
    status: BookingStatus.CONFIRMED,
  },
];

function readEnvOrDefault(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : fallback;
}

function requirePassword(envName: string): string {
  const value = process.env[envName]?.trim();
  if (!value) {
    throw new Error(
      `Missing ${envName}: seed passwords must be set explicitly in the environment`,
    );
  }
  return value;
}

function buildDefaultAccounts(): SeedUserSpec[] {
  return [
    {
      email: readEnvOrDefault("SEED_ADMIN_EMAIL", "admin@booking.local"),
      password: requirePassword("SEED_ADMIN_PASSWORD"),
      fullName: "System Admin",
      role: Role.ADMIN,
    },
    {
      email: readEnvOrDefault("SEED_STAFF_EMAIL", "staff@booking.local"),
      password: requirePassword("SEED_STAFF_PASSWORD"),
      fullName: "Booking Staff",
      role: Role.STAFF,
    },
    {
      email: readEnvOrDefault("SEED_CUSTOMER_EMAIL", "customer@booking.local"),
      password: requirePassword("SEED_CUSTOMER_PASSWORD"),
      fullName: "Sample Customer",
      role: Role.CUSTOMER,
    },
  ];
}

function nextWholeHourUtc(now: Date): Date {
  const rounded = new Date(now);
  rounded.setUTCMinutes(0, 0, 0);
  rounded.setUTCHours(rounded.getUTCHours() + 1);
  return rounded;
}

export async function seedUsers(prisma: PrismaClient): Promise<void> {
  const accounts = buildDefaultAccounts();

  for (const account of accounts) {
    const email = account.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(
      account.password,
      BCRYPT_SALT_ROUNDS,
    );

    await prisma.user.upsert({
      where: { email },
      update: {
        passwordHash,
        fullName: account.fullName,
        role: account.role,
        isActive: true,
      },
      create: {
        email,
        passwordHash,
        fullName: account.fullName,
        role: account.role,
        isActive: true,
      },
    });
  }
}

export async function seedCatalogAndSchedules(
  prisma: PrismaClient,
): Promise<void> {
  const categoryIdsBySlug = new Map<string, string>();
  for (const category of SEED_CATEGORIES) {
    const existing = await prisma.category.findFirst({
      where: {
        OR: [
          { slug: { equals: category.slug, mode: "insensitive" } },
          { name: { equals: category.name, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });

    const saved = existing
      ? await prisma.category.update({
          where: { id: existing.id },
          data: {
            name: category.name,
            slug: category.slug,
            isActive: true,
          },
          select: { id: true },
        })
      : await prisma.category.create({
          data: {
            name: category.name,
            slug: category.slug,
            isActive: true,
          },
          select: { id: true },
        });
    categoryIdsBySlug.set(category.slug, saved.id);
  }

  const providerIdsByName = new Map<string, string>();
  for (const provider of SEED_PROVIDERS) {
    const existing = await prisma.provider.findFirst({
      where: { name: { equals: provider.name, mode: "insensitive" } },
      select: { id: true },
    });

    const saved = existing
      ? await prisma.provider.update({
          where: { id: existing.id },
          data: {
            name: provider.name,
            address: provider.address,
            phone: provider.phone,
            isActive: true,
          },
          select: { id: true },
        })
      : await prisma.provider.create({
          data: {
            name: provider.name,
            address: provider.address,
            phone: provider.phone,
            isActive: true,
          },
          select: { id: true },
        });
    providerIdsByName.set(provider.name, saved.id);
  }

  const serviceByKey = new Map<
    string,
    { id: string; durationMinutes: number; capacity: number }
  >();
  for (const service of SEED_SERVICES) {
    const providerId = providerIdsByName.get(service.providerName);
    const categoryId = categoryIdsBySlug.get(service.categorySlug);
    if (!providerId || !categoryId) {
      throw new Error(
        `Missing catalog dependency for service "${service.name}"`,
      );
    }

    const existing = await prisma.service.findFirst({
      where: {
        providerId,
        name: { equals: service.name, mode: "insensitive" },
      },
      select: { id: true },
    });

    const saved = existing
      ? await prisma.service.update({
          where: { id: existing.id },
          data: {
            categoryId,
            name: service.name,
            description: service.description,
            durationMinutes: service.durationMinutes,
            price: service.price,
            capacity: service.capacity,
            bookingMode: service.bookingMode,
            isActive: true,
          },
          select: { id: true, durationMinutes: true, capacity: true },
        })
      : await prisma.service.create({
          data: {
            providerId,
            categoryId,
            name: service.name,
            description: service.description,
            durationMinutes: service.durationMinutes,
            price: service.price,
            capacity: service.capacity,
            bookingMode: service.bookingMode,
            isActive: true,
          },
          select: { id: true, durationMinutes: true, capacity: true },
        });

    serviceByKey.set(`${service.providerName}::${service.name}`, saved);
  }

  const unitIdByKey = new Map<string, string>();
  for (const unit of SEED_SERVICE_UNITS) {
    const service = serviceByKey.get(
      `${unit.providerName}::${unit.serviceName}`,
    );
    if (!service) {
      throw new Error(
        `Missing service for service unit "${unit.serviceName}" / "${unit.name}"`,
      );
    }

    const existing = await prisma.serviceUnit.findFirst({
      where: {
        serviceId: service.id,
        name: { equals: unit.name, mode: "insensitive" },
      },
      select: { id: true },
    });

    const saved = existing
      ? await prisma.serviceUnit.update({
          where: { id: existing.id },
          data: {
            name: unit.name,
            isActive: true,
          },
          select: { id: true },
        })
      : await prisma.serviceUnit.create({
          data: {
            serviceId: service.id,
            name: unit.name,
            isActive: true,
          },
          select: { id: true },
        });

    unitIdByKey.set(
      `${unit.providerName}::${unit.serviceName}::${unit.name}`,
      saved.id,
    );
  }

  const now = new Date();
  const baseUtc = nextWholeHourUtc(now);
  for (const slot of SEED_SCHEDULES) {
    const serviceKey = `${slot.providerName}::${slot.serviceName}`;
    const service = serviceByKey.get(serviceKey);
    const serviceUnitId = unitIdByKey.get(`${serviceKey}::${slot.unitName}`);
    if (!service || !serviceUnitId) {
      throw new Error(
        `Missing service or unit for schedule "${slot.serviceName}" / "${slot.unitName}"`,
      );
    }

    const startTime = new Date(
      baseUtc.getTime() + slot.offsetHours * 60 * 60 * 1000,
    );
    const endTime = new Date(
      startTime.getTime() + service.durationMinutes * 60 * 1000,
    );
    const capacity = slot.capacity ?? service.capacity;

    const existing = await prisma.schedule.findUnique({
      where: { id: slot.id },
      select: { id: true, bookedCount: true, startTime: true },
    });

    if (!existing) {
      await prisma.schedule.create({
        data: {
          id: slot.id,
          serviceUnitId,
          serviceId: service.id,
          startTime,
          endTime,
          capacity,
          bookedCount: 0,
          isActive: true,
        },
      });
    } else if (existing.bookedCount === 0 && existing.startTime <= now) {
      await prisma.schedule.update({
        where: { id: slot.id },
        data: {
          serviceUnitId,
          startTime,
          endTime,
          capacity,
          isActive: true,
        },
      });
    }
  }
}

export async function seedBookings(prisma: PrismaClient): Promise<void> {
  const customerEmail = readEnvOrDefault(
    "SEED_CUSTOMER_EMAIL",
    "customer@booking.local",
  ).toLowerCase();
  const staffEmail = readEnvOrDefault(
    "SEED_STAFF_EMAIL",
    "staff@booking.local",
  ).toLowerCase();

  await prisma.$transaction(async (tx) => {
    const [customer, staff] = await Promise.all([
      tx.user.findUnique({
        where: { email: customerEmail },
        select: { id: true },
      }),
      tx.user.findUnique({
        where: { email: staffEmail },
        select: { id: true },
      }),
    ]);

    if (!customer) {
      throw new Error(`Missing seeded customer user "${customerEmail}"`);
    }
    if (!staff) {
      throw new Error(`Missing seeded staff user "${staffEmail}"`);
    }

    for (const spec of SEED_BOOKINGS) {
      const existing = await tx.booking.findUnique({
        where: { id: spec.id },
        select: { id: true },
      });
      if (existing) {
        continue;
      }

      const schedule = await tx.schedule.findUniqueOrThrow({
        where: { id: spec.scheduleId },
        select: {
          id: true,
          capacity: true,
          bookedCount: true,
          service: {
            select: {
              price: true,
              bookingMode: true,
            },
          },
        },
      });

      const reservedSeats = spec.isExclusive
        ? schedule.capacity
        : spec.quantity;
      if (schedule.bookedCount + reservedSeats > schedule.capacity) {
        throw new Error(
          `Seed booking ${spec.id} exceeds capacity on schedule ${spec.scheduleId}`,
        );
      }

      const totalPrice =
        spec.isExclusive &&
        schedule.service.bookingMode === BookingMode.EXCLUSIVE_ONLY
          ? BigInt(schedule.service.price)
          : BigInt(schedule.service.price) * BigInt(reservedSeats);

      await tx.booking.create({
        data: {
          id: spec.id,
          customerId: customer.id,
          scheduleId: schedule.id,
          processedById:
            spec.status === BookingStatus.CONFIRMED ? staff.id : null,
          quantity: spec.quantity,
          isExclusive: spec.isExclusive,
          reservedSeats,
          status: spec.status,
          unitPrice: schedule.service.price,
          totalPrice,
          cancellationFee: 0n,
        },
      });

      await tx.schedule.update({
        where: { id: schedule.id },
        data: { bookedCount: { increment: reservedSeats } },
      });
    }
  });
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedUsers(prisma);
    await seedCatalogAndSchedules(prisma);
    await seedBookings(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (typeof require !== "undefined" && require.main === module) {
  main().catch((error: unknown) => {
    console.error("Failed to seed database:", error);
    process.exit(1);
  });
}
