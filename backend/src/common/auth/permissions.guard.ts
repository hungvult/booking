import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from "./auth.decorators";
import type { AuthenticatedRequest } from "./auth.types";
import type { Permission } from "./rbac.constants";

/** Enforces @RequirePermissions() metadata on authenticated requests, failing closed when unauthenticated. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (
      isPublic &&
      (!requiredPermissions || requiredPermissions.length === 0)
    ) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Authentication required",
      });
    }

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const granted = new Set(user.permissions);
    const hasAllPermissions = requiredPermissions.every((permission) =>
      granted.has(permission),
    );
    if (!hasAllPermissions) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Insufficient permissions",
      });
    }

    return true;
  }
}
