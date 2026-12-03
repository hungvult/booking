import { INestApplication, ValidationPipe } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Test } from "@nestjs/testing";
import {
  AuthResponseDto,
  AuthUserDto,
  RefreshResponseDto,
} from "./auth-response.dto";
import { LoginDto } from "./login.dto";
import { RegisterDto } from "./register.dto";

describe("Auth DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("normalizes email and fullName while preserving password whitespace on RegisterDto", async () => {
    const dto = await pipe.transform(
      {
        email: "  User.Name@Booking.Local  ",
        password: "  Secret123  ",
        fullName: "  Alex Nguyen  ",
      },
      { type: "body", metatype: RegisterDto },
    );

    expect(dto).toBeInstanceOf(RegisterDto);
    expect(dto.email).toBe("user.name@booking.local");
    expect(dto.password).toBe("  Secret123  ");
    expect(dto.fullName).toBe("Alex Nguyen");
  });

  it("enforces password minLength 8 and 72 UTF-8 byte ceiling on RegisterDto", async () => {
    await expect(
      pipe.transform(
        {
          email: "user@booking.local",
          password: "short7!",
          fullName: "Alex",
        },
        { type: "body", metatype: RegisterDto },
      ),
    ).rejects.toMatchObject({ status: 400 });

    const exactly72Bytes = "a".repeat(72);
    const ok = await pipe.transform(
      {
        email: "user@booking.local",
        password: exactly72Bytes,
        fullName: "Alex",
      },
      { type: "body", metatype: RegisterDto },
    );
    expect(ok.password).toBe(exactly72Bytes);

    // 20 4-byte UTF-8 emojis = 40 UTF-16 chars, 80 UTF-8 bytes (> 72 byte bcrypt cap).
    const eightyUtf8Bytes = "🔐".repeat(20);
    await expect(
      pipe.transform(
        {
          email: "user@booking.local",
          password: eightyUtf8Bytes,
          fullName: "Alex",
        },
        { type: "body", metatype: RegisterDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("handles non-string inputs cleanly without throwing 500", async () => {
    await expect(
      pipe.transform(
        { email: 123, password: 456, fullName: 789 },
        { type: "body", metatype: RegisterDto },
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      pipe.transform(
        { email: 123, password: 456 },
        { type: "body", metatype: LoginDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("allows seeded/legacy non-8-char passwords on LoginDto while capping at 72 UTF-8 bytes", async () => {
    const shortLogin = await pipe.transform(
      {
        email: "  ADMIN@Booking.Local ",
        password: "pass",
      },
      { type: "body", metatype: LoginDto },
    );
    expect(shortLogin.email).toBe("admin@booking.local");
    expect(shortLogin.password).toBe("pass");

    await expect(
      pipe.transform(
        {
          email: "admin@booking.local",
          password: "",
        },
        { type: "body", metatype: LoginDto },
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      pipe.transform(
        {
          email: "admin@booking.local",
          password: "🔐".repeat(20),
        },
        { type: "body", metatype: LoginDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("generates OpenAPI component schemas via @ApiProperty on request and response DTO classes", async () => {
    const moduleRef = await Test.createTestingModule({}).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle("Test").setVersion("1.0").build(),
      {
        extraModels: [
          RegisterDto,
          LoginDto,
          AuthUserDto,
          AuthResponseDto,
          RefreshResponseDto,
        ],
      },
    );

    const schemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, unknown> }
    >;

    expect(Object.keys(schemas?.RegisterDto?.properties ?? {})).toEqual(
      expect.arrayContaining(["email", "password", "fullName"]),
    );
    expect(Object.keys(schemas?.LoginDto?.properties ?? {})).toEqual(
      expect.arrayContaining(["email", "password"]),
    );
    expect(Object.keys(schemas?.AuthUserDto?.properties ?? {})).toEqual(
      expect.arrayContaining([
        "id",
        "email",
        "fullName",
        "role",
        "permissions",
      ]),
    );
    expect(Object.keys(schemas?.AuthResponseDto?.properties ?? {})).toEqual(
      expect.arrayContaining(["user", "accessToken"]),
    );
    expect(Object.keys(schemas?.RefreshResponseDto?.properties ?? {})).toEqual(
      expect.arrayContaining(["accessToken"]),
    );

    await app.close();
  });
});
