import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcrypt";

const BCRYPT_SALT_ROUNDS = 10;

interface SeedUserSpec {
  email: string;
  password: string;
  fullName: string;
  role: Role;
}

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

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedUsers(prisma);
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
