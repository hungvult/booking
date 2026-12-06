import { Role } from "@prisma/client";
import { Test, TestingModule } from "@nestjs/testing";
import bcrypt from "bcrypt";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { AuthService } from "../src/modules/auth/auth.service";
import { UsersService } from "../src/modules/users/users.service";

describe("PostgreSQL READ COMMITTED Concurrency & Lock Integration", () => {
  let moduleRef: TestingModule | undefined;
  let prisma: PrismaService;
  let usersService: UsersService;
  let authService: AuthService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash("StrongPassword1!", 11);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService);
    usersService = moduleRef.get(UsersService);
    authService = moduleRef.get(AuthService);
  });

  beforeEach(async () => {
    await cleanBookingsAndUsers(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanBookingsAndUsers(prisma);
    }
    await moduleRef?.close();
  });

  it("serializes concurrent cross-admin demotions via EvalPlanQual and FOR NO KEY UPDATE ORDER BY id", async () => {
    const [admin1, admin2] = await Promise.all([
      prisma.user.create({
        data: {
          email: "pg-admin1@booking.local",
          passwordHash,
          fullName: "PG Admin 1",
          role: Role.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: "pg-admin2@booking.local",
          passwordHash,
          fullName: "PG Admin 2",
          role: Role.ADMIN,
          isActive: true,
        },
      }),
    ]);

    const results = await Promise.allSettled([
      usersService.updateUserRole(admin2.id, { role: Role.STAFF }),
      usersService.updateUserRole(admin1.id, { role: Role.STAFF }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      status: 409,
      response: { code: "LAST_ACTIVE_ADMIN" },
    });

    const activeAdmins = await prisma.user.count({
      where: { role: Role.ADMIN, isActive: true },
    });
    expect(activeAdmins).toBe(1);
  });

  it("serializes concurrent cross-admin deactivations in real PostgreSQL leaving exactly 1 active admin", async () => {
    const [admin1, admin2] = await Promise.all([
      prisma.user.create({
        data: {
          email: "pg-deact-admin1@booking.local",
          passwordHash,
          fullName: "PG Admin 1",
          role: Role.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: "pg-deact-admin2@booking.local",
          passwordHash,
          fullName: "PG Admin 2",
          role: Role.ADMIN,
          isActive: true,
        },
      }),
    ]);

    const results = await Promise.allSettled([
      usersService.updateUserStatus(admin2.id, { isActive: false }, admin1.id),
      usersService.updateUserStatus(admin1.id, { isActive: false }, admin2.id),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      status: 409,
      response: { code: "LAST_ACTIVE_ADMIN" },
    });

    const activeAdmins = await prisma.user.count({
      where: { role: Role.ADMIN, isActive: true },
    });
    expect(activeAdmins).toBe(1);
  });

  it("never leaves unrevoked refresh tokens when deactivation races concurrently with AuthService.refresh", async () => {
    const admin = await prisma.user.create({
      data: {
        email: "pg-race-admin@booking.local",
        passwordHash,
        fullName: "PG Admin",
        role: Role.ADMIN,
        isActive: true,
      },
    });

    for (let round = 0; round < 5; round++) {
      const target = await prisma.user.create({
        data: {
          email: `pg-refresh-target-${round}@booking.local`,
          passwordHash,
          fullName: `Refresh Target ${round}`,
          role: Role.CUSTOMER,
          isActive: true,
        },
      });
      const login = await authService.login({
        email: target.email,
        password: "StrongPassword1!",
      });

      const [deactOutcome, refreshOutcome] = await Promise.allSettled([
        usersService.updateUserStatus(target.id, { isActive: false }, admin.id),
        authService.refresh(login.refreshToken),
      ]);

      expect(deactOutcome.status).toBe("fulfilled");
      if (refreshOutcome.status === "fulfilled") {
        // If rotation committed before deactivation locked the user row, deactivation must have revoked the rotated token too.
        await expect(
          authService.refresh(refreshOutcome.value.refreshToken),
        ).rejects.toMatchObject({ status: 401 });
      }

      const activeTokenCount = await prisma.refreshToken.count({
        where: { userId: target.id, revokedAt: null },
      });
      expect(activeTokenCount).toBe(0);
    }
  });

  it("never leaves unrevoked refresh tokens when deactivation races concurrently with AuthService.login", async () => {
    const admin = await prisma.user.create({
      data: {
        email: "pg-login-race-admin@booking.local",
        passwordHash,
        fullName: "PG Login Race Admin",
        role: Role.ADMIN,
        isActive: true,
      },
    });

    for (let round = 0; round < 5; round++) {
      const target = await prisma.user.create({
        data: {
          email: `pg-login-target-${round}@booking.local`,
          passwordHash,
          fullName: `Login Target ${round}`,
          role: Role.CUSTOMER,
          isActive: true,
        },
      });

      const [deactOutcome, loginOutcome] = await Promise.allSettled([
        usersService.updateUserStatus(target.id, { isActive: false }, admin.id),
        authService.login({
          email: target.email,
          password: "StrongPassword1!",
        }),
      ]);

      expect(deactOutcome.status).toBe("fulfilled");
      if (loginOutcome.status === "fulfilled") {
        // If login committed before deactivation locked users, deactivation must have revoked the issued refresh token.
        await expect(
          authService.refresh(loginOutcome.value.refreshToken),
        ).rejects.toMatchObject({ status: 401 });
      }

      const activeTokenCount = await prisma.refreshToken.count({
        where: { userId: target.id, revokedAt: null },
      });
      expect(activeTokenCount).toBe(0);
    }
  });
});

async function cleanBookingsAndUsers(prisma: PrismaService): Promise<void> {
  await prisma.booking.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
}
