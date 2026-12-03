import { jest } from "@jest/globals";
import { Test, TestingModule } from "@nestjs/testing";
import { AppModule } from "./app.module";
import { JwtAuthGuard } from "./common/auth/jwt-auth.guard";
import { PermissionsGuard } from "./common/auth/permissions.guard";
import { PrismaService } from "./common/prisma/prisma.service";

describe("AppModule", () => {
  let moduleRef: TestingModule | undefined;

  afterEach(async () => {
    await moduleRef?.close();
    moduleRef = undefined;
  });

  it("compiles with unit-test env defaults without loading a .env file", async () => {
    expect(process.env.NODE_ENV).toBe("test");
    expect(process.env.DATABASE_URL).toBeTruthy();

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ checkConnection: jest.fn() })
      .compile();

    expect(moduleRef.get(AppModule)).toBeInstanceOf(AppModule);
    expect(moduleRef.get(JwtAuthGuard, { strict: false })).toBeInstanceOf(
      JwtAuthGuard,
    );
    expect(moduleRef.get(PermissionsGuard, { strict: false })).toBeInstanceOf(
      PermissionsGuard,
    );
  });
});
