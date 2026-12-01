import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
  Public,
  RequirePermissions,
} from "./auth.decorators";
import { getPermissionsForRole, ROLE_PERMISSIONS } from "./rbac.constants";

@Public()
class PublicDummyController {
  @Public()
  publicAction(this: void): void {}
}

class ProtectedDummyController {
  @RequirePermissions("user:manage", "service:read")
  manageAction(this: void): void {}
}

describe("ROLE_PERMISSIONS and auth decorators", () => {
  const reflector = new Reflector();

  it("defines exact Spec 3.4 permissions for CUSTOMER, STAFF, and ADMIN", () => {
    expect(ROLE_PERMISSIONS[Role.CUSTOMER]).toEqual([
      "service:read",
      "provider:read",
      "schedule:read",
      "booking:create",
      "booking:read_own",
      "booking:cancel_own",
    ]);
    expect(ROLE_PERMISSIONS[Role.CUSTOMER]).not.toContain("user:manage");
    expect(ROLE_PERMISSIONS[Role.CUSTOMER]).not.toContain("service:manage");
    expect(ROLE_PERMISSIONS[Role.CUSTOMER]).not.toContain("booking:read_all");
    expect(ROLE_PERMISSIONS[Role.CUSTOMER]).not.toContain("report:read");

    expect(ROLE_PERMISSIONS[Role.STAFF]).toEqual([
      "service:read",
      "service:manage",
      "provider:read",
      "provider:manage",
      "schedule:read",
      "schedule:manage",
      "booking:read_all",
      "booking:process",
      "report:read",
    ]);
    expect(ROLE_PERMISSIONS[Role.STAFF]).not.toContain("user:manage");

    expect(ROLE_PERMISSIONS[Role.ADMIN]).toEqual([
      ...ROLE_PERMISSIONS[Role.STAFF],
      "user:manage",
    ]);
  });

  it("returns empty array fallback for unknown roles", () => {
    expect(getPermissionsForRole(Role.ADMIN)).toBe(
      ROLE_PERMISSIONS[Role.ADMIN],
    );
    expect(getPermissionsForRole("UNKNOWN" as Role)).toEqual([]);
  });

  it("attaches IS_PUBLIC_KEY and PERMISSIONS_KEY metadata cleanly", () => {
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, PublicDummyController)).toBe(
      true,
    );
    expect(
      reflector.get<boolean>(
        IS_PUBLIC_KEY,
        PublicDummyController.prototype.publicAction,
      ),
    ).toBe(true);
    expect(
      reflector.get<string[]>(
        PERMISSIONS_KEY,
        ProtectedDummyController.prototype.manageAction,
      ),
    ).toEqual(["user:manage", "service:read"]);
  });
});
