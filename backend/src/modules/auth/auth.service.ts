import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Prisma, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import type { CookieOptions } from "express";
import { createHash, randomUUID } from "node:crypto";
import { getPermissionsForRole } from "../../common/auth/rbac.constants";
import {
  EnvConfig,
  parseDurationToSeconds,
} from "../../common/config/env.validation";
import { PrismaService } from "../../common/prisma/prisma.service";
import type {
  AuthResponseDto,
  AuthUserDto,
  RefreshResponseDto,
} from "./dto/auth-response.dto";
import type { LoginDto } from "./dto/login.dto";
import type { RegisterDto } from "./dto/register.dto";

export const REFRESH_TOKEN_COOKIE_NAME = "refresh_token";
export const REFRESH_TOKEN_COOKIE_PATH = "/api/v1/auth";

const BCRYPT_SALT_ROUNDS = 11;
// Precomputed cost-11 dummy digest (never a valid credential) to equalize missing-user login timing.
const DUMMY_PASSWORD_HASH =
  "$2b$11$49wwVsWpppCHlpTvGhxPOulBG9aG5MXqy0WlTJalFIWwyn5mPLVt.";
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface JwtRefreshPayload {
  sub: string;
  jti: string;
  type: "refresh";
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  refreshTokenHash: string;
  refreshExpiresAt: Date;
}

type RefreshOutcome =
  | { status: "OK"; accessToken: string; refreshToken: string }
  | { status: "INVALID" | "REUSED" | "EXPIRED" | "INACTIVE" };

function hashRefreshToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function isValidRefreshPayload(payload: unknown): payload is JwtRefreshPayload {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }

  const record = payload as Record<string, unknown>;
  return (
    record.type === "refresh" &&
    typeof record.sub === "string" &&
    UUID_REGEX.test(record.sub) &&
    typeof record.jti === "string" &&
    UUID_REGEX.test(record.jti)
  );
}

/** Handles credential authentication, bcrypt hashing, and rotating HTTP-only refresh sessions. */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  getCookieOptions(): CookieOptions {
    const refreshTtlSeconds = parseDurationToSeconds(
      this.configService.get("JWT_REFRESH_EXPIRES_IN", { infer: true }),
    );
    return {
      ...this.getClearCookieOptions(),
      maxAge: refreshTtlSeconds * 1000,
    };
  }

  getClearCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.configService.get("COOKIE_SECURE", { infer: true }),
      sameSite: "lax",
      path: REFRESH_TOKEN_COOKIE_PATH,
    };
  }

  async register(
    dto: RegisterDto,
  ): Promise<{ response: AuthResponseDto; refreshToken: string }> {
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: "EMAIL_ALREADY_EXISTS",
        message: "Email already exists",
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await this.createCustomerUser(
        tx,
        email,
        passwordHash,
        fullName,
      );

      const tokens = await this.issueTokenPair(user);
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: tokens.refreshTokenHash,
          expiresAt: tokens.refreshExpiresAt,
        },
      });

      return { user, tokens };
    });

    return {
      response: {
        user: this.toAuthUser(created.user),
        accessToken: created.tokens.accessToken,
      },
      refreshToken: created.tokens.refreshToken,
    };
  }

  private async createCustomerUser(
    tx: Prisma.TransactionClient,
    email: string,
    passwordHash: string,
    fullName: string,
  ): Promise<{ id: string; email: string; fullName: string; role: Role }> {
    try {
      return await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          role: Role.CUSTOMER,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException({
          code: "EMAIL_ALREADY_EXISTS",
          message: "Email already exists",
        });
      }
      throw error;
    }
  }

  async login(
    dto: LoginDto,
  ): Promise<{ response: AuthResponseDto; refreshToken: string }> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        passwordHash: true,
        isActive: true,
      },
    });

    // Always run bcrypt.compare (using a dummy cost-11 hash on missing users)
    // before checking isActive so response timing cannot enumerate emails and
    // unauthenticated wrong-password probes cannot reveal inactive accounts.
    const passwordMatch = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    if (!user || !passwordMatch) {
      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
    }

    if (!user.isActive) {
      throw new UnauthorizedException({
        code: "USER_INACTIVE",
        message: "Account is inactive",
      });
    }

    const { lockedUser, tokens } = await this.prisma.$transaction(
      async (tx) => {
        const currentUser = await this.lockUserForShare(tx, user.id);
        if (!currentUser || !currentUser.isActive) {
          throw new UnauthorizedException({
            code: "USER_INACTIVE",
            message: "Account is inactive",
          });
        }

        const pair = await this.issueTokenPair(currentUser);
        await tx.refreshToken.create({
          data: {
            userId: currentUser.id,
            tokenHash: pair.refreshTokenHash,
            expiresAt: pair.refreshExpiresAt,
          },
        });

        return { lockedUser: currentUser, tokens: pair };
      },
    );

    return {
      response: {
        user: this.toAuthUser(lockedUser),
        accessToken: tokens.accessToken,
      },
      refreshToken: tokens.refreshToken,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
  ): Promise<{ response: RefreshResponseDto; refreshToken: string }> {
    if (
      typeof rawRefreshToken !== "string" ||
      rawRefreshToken.trim().length === 0
    ) {
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_MISSING",
        message: "Refresh token is missing",
      });
    }

    const payload = await this.verifyRefreshToken(rawRefreshToken);
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const outcome = await this.rotateRefreshSession(tokenHash, payload.sub);

    if (outcome.status !== "OK") {
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_INVALID",
        message: "Invalid or expired refresh token",
      });
    }

    return {
      response: { accessToken: outcome.accessToken },
      refreshToken: outcome.refreshToken,
    };
  }

  async logout(userId: string, rawRefreshToken?: string): Promise<void> {
    if (
      typeof rawRefreshToken !== "string" ||
      rawRefreshToken.trim().length === 0
    ) {
      return;
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        tokenHash,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  private async verifyRefreshToken(
    rawRefreshToken: string,
  ): Promise<JwtRefreshPayload> {
    const refreshSecret = this.configService.get("JWT_REFRESH_SECRET", {
      infer: true,
    });
    let payload: unknown;
    try {
      payload = await this.jwtService.verifyAsync<Record<string, unknown>>(
        rawRefreshToken,
        {
          secret: refreshSecret,
          algorithms: ["HS256"],
        },
      );
    } catch {
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_INVALID",
        message: "Invalid or expired refresh token",
      });
    }

    if (!isValidRefreshPayload(payload)) {
      throw new UnauthorizedException({
        code: "REFRESH_TOKEN_INVALID",
        message: "Invalid or expired refresh token",
      });
    }

    return payload;
  }

  private async rotateRefreshSession(
    tokenHash: string,
    expectedUserId: string,
  ): Promise<RefreshOutcome> {
    const now = new Date();

    return this.prisma.$transaction(async (tx): Promise<RefreshOutcome> => {
      // Lock user row (`FOR SHARE`) before accessing refresh_tokens to preserve
      // strict `users -> refresh_tokens` lock order and serialize with deactivation.
      const lockedUser = await this.lockUserForShare(tx, expectedUserId);

      const stored = await tx.refreshToken.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          userId: true,
          expiresAt: true,
          revokedAt: true,
        },
      });

      if (!stored || stored.userId !== expectedUserId) {
        return { status: "INVALID" };
      }

      if (stored.revokedAt !== null) {
        await tx.refreshToken.updateMany({
          where: { userId: stored.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "REUSED" };
      }

      if (!lockedUser || !lockedUser.isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: stored.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "INACTIVE" };
      }

      if (stored.expiresAt <= now) {
        await tx.refreshToken.updateMany({
          where: { id: stored.id, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "EXPIRED" };
      }

      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (claimed.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { userId: stored.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "REUSED" };
      }

      const tokens = await this.issueTokenPair(lockedUser);
      await tx.refreshToken.create({
        data: {
          userId: lockedUser.id,
          tokenHash: tokens.refreshTokenHash,
          expiresAt: tokens.refreshExpiresAt,
        },
      });

      return {
        status: "OK",
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    });
  }

  private async lockUserForShare(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<{
    id: string;
    email: string;
    fullName: string;
    role: Role;
    isActive: boolean;
  } | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        email: string;
        fullName: string;
        role: Role;
        isActive: boolean;
      }>
    >`SELECT id, email, full_name AS "fullName", role, is_active AS "isActive" FROM users WHERE id = ${userId}::uuid FOR SHARE`;
    return rows[0] ?? null;
  }

  private async issueTokenPair(user: {
    id: string;
    email: string;
    role: Role;
  }): Promise<TokenPair> {
    const accessSecret = this.configService.get("JWT_ACCESS_SECRET", {
      infer: true,
    });
    const refreshSecret = this.configService.get("JWT_REFRESH_SECRET", {
      infer: true,
    });
    const accessTtlSeconds = parseDurationToSeconds(
      this.configService.get("JWT_ACCESS_EXPIRES_IN", { infer: true }),
    );
    const refreshTtlSeconds = parseDurationToSeconds(
      this.configService.get("JWT_REFRESH_EXPIRES_IN", { infer: true }),
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          role: user.role,
          type: "access",
        },
        {
          secret: accessSecret,
          algorithm: "HS256",
          expiresIn: accessTtlSeconds,
        },
      ),
      this.jwtService.signAsync(
        {
          sub: user.id,
          jti: randomUUID(),
          type: "refresh",
        },
        {
          secret: refreshSecret,
          algorithm: "HS256",
          expiresIn: refreshTtlSeconds,
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
      refreshTokenHash: hashRefreshToken(refreshToken),
      refreshExpiresAt: new Date(Date.now() + refreshTtlSeconds * 1000),
    };
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    fullName: string;
    role: Role;
  }): AuthUserDto {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      permissions: getPermissionsForRole(user.role),
    };
  }
}
