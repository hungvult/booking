import { CustomDecorator, SetMetadata } from "@nestjs/common";
import type { Permission } from "./rbac.constants";

export const IS_PUBLIC_KEY = "isPublic";
export const PERMISSIONS_KEY = "permissions";

/** Marks a controller or handler as exempt from authentication unless permissions are explicitly required. */
export const Public = (): CustomDecorator<string> =>
  SetMetadata(IS_PUBLIC_KEY, true);

/** Declares required RBAC permissions checked by PermissionsGuard. */
export const RequirePermissions = (
  ...permissions: [Permission, ...Permission[]]
): CustomDecorator<string> => SetMetadata(PERMISSIONS_KEY, permissions);
