import {
  CanActivate,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { EnvConfig } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { IS_PUBLIC_KEY } from "./auth.decorators";
import type { AuthenticatedRequest, JwtAccessPayload } from "./auth.types";
import { getPermissionsForRole } from "./rbac.constants";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractBearerToken(
  authorization: string | string[] | undefined,
): string {
  if (typeof authorization !== "string") {
    throw new UnauthorizedException({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!match) {
    throw new UnauthorizedException({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  return match[1];
}

function invalidTokenException(): UnauthorizedException {
  return new UnauthorizedException({
    code: "INVALID_TOKEN",
    message: "Invalid or expired access token",
  });
}

function isValidAccessPayload(payload: unknown): payload is JwtAccessPayload {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }

  const record = payload as Record<string, unknown>;
  return (
    record.type === "access" &&
    typeof record.sub === "string" &&
    UUID_REGEX.test(record.sub)
  );
}

/** Authenticates Bearer HS256 access tokens and attaches active user permissions unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(request.headers.authorization);
    const secret = this.configService.get("JWT_ACCESS_SECRET", { infer: true });

    if (typeof secret !== "string" || secret.trim().length === 0) {
      throw new InternalServerErrorException(
        "JWT_ACCESS_SECRET is not configured",
      );
    }

    let payload: unknown;
    try {
      payload = await this.jwtService.verifyAsync<Record<string, unknown>>(
        token,
        {
          secret: secret.trim(),
          algorithms: ["HS256"],
        },
      );
    } catch {
      throw invalidTokenException();
    }

    if (!isValidAccessPayload(payload)) {
      throw invalidTokenException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw invalidTokenException();
    }

    request.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      permissions: getPermissionsForRole(user.role),
    };
    return true;
  }
}
