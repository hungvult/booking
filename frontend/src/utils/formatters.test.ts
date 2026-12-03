import { describe, expect, it } from "vitest";
import {
  formatPermissionLabel,
  formatRoleLabel,
  formatVnd,
} from "./formatters";

describe("formatters", () => {
  it("formats VND integer amounts with dot separators and đồng suffix", () => {
    expect(formatVnd(0)).toBe("0 ₫");
    expect(formatVnd(150000)).toBe("150.000 ₫");
    expect(formatVnd(2500000)).toBe("2.500.000 ₫");
    expect(formatVnd(-75000)).toBe("-75.000 ₫");
  });

  it("throws or guards cleanly against non-finite amounts", () => {
    expect(formatVnd(Number.NaN)).toBe("0 ₫");
    expect(formatVnd(Number.POSITIVE_INFINITY)).toBe("0 ₫");
  });

  it("formats role and permission labels in clean English", () => {
    expect(formatRoleLabel("CUSTOMER")).toBe("Customer");
    expect(formatRoleLabel("STAFF")).toBe("Staff");
    expect(formatRoleLabel("ADMIN")).toBe("Admin");
    expect(formatPermissionLabel("booking:read_own")).toBe("Booking: Read own");
    expect(formatPermissionLabel("user:manage")).toBe("User: Manage");
  });
});
