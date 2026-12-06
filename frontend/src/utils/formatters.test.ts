import { describe, expect, it } from "vitest";
import {
  formatBookingModeLabel,
  formatDateTime,
  formatPermissionLabel,
  formatRoleLabel,
  formatStatusLabel,
  formatTimeWindow,
  formatVnd,
  slugifyCategoryName,
} from "./formatters";

describe("formatters", () => {
  it("formats VND integer amounts with dot separators and đồng suffix", () => {
    expect(formatVnd(0)).toBe("0 ₫");
    expect(formatVnd(150000)).toBe("150.000 ₫");
    expect(formatVnd(2500000)).toBe("2.500.000 ₫");
    expect(formatVnd(-75000)).toBe("-75.000 ₫");
  });

  it("guards cleanly against non-finite amounts", () => {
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

  it("formats booking modes into clean English labels", () => {
    expect(formatBookingModeLabel("SHARED_ONLY")).toBe("Shared only");
    expect(formatBookingModeLabel("EXCLUSIVE_ONLY")).toBe("Exclusive only");
    expect(formatBookingModeLabel("BOTH")).toBe("Shared or exclusive");
    expect(formatBookingModeLabel("UNKNOWN_MODE")).toBe("Unknown mode");
  });

  it("formats lifecycle, availability, and booking-mode statuses cleanly", () => {
    expect(formatStatusLabel("OPEN")).toBe("Open");
    expect(formatStatusLabel("FULL")).toBe("Full");
    expect(formatStatusLabel("DISABLED")).toBe("Disabled");
    expect(formatStatusLabel("ACTIVE")).toBe("Active");
    expect(formatStatusLabel("INACTIVE")).toBe("Inactive");
    expect(formatStatusLabel("PENDING")).toBe("Pending");
    expect(formatStatusLabel("CONFIRMED")).toBe("Confirmed");
    expect(formatStatusLabel("REJECTED")).toBe("Rejected");
    expect(formatStatusLabel("CANCELLED")).toBe("Cancelled");
    expect(formatStatusLabel("COMPLETED")).toBe("Completed");
    expect(formatStatusLabel("SHARED_ONLY")).toBe("Shared only");
    expect(formatStatusLabel("EXCLUSIVE_ONLY")).toBe("Exclusive only");
    expect(formatStatusLabel("BOTH")).toBe("Shared or exclusive");
    expect(formatStatusLabel("in_progress")).toBe("In progress");
    expect(formatStatusLabel("   ")).toBe("");
  });

  it("formats ISO timestamps and time windows cleanly without prohibited separators", () => {
    const start = "2026-12-06T09:00:00.000Z";
    const sameDayEnd = "2026-12-06T10:30:00.000Z";
    const nextDayEnd = "2026-12-07T01:00:00.000Z";

    const formattedDate = formatDateTime(start);
    expect(formattedDate).toMatch(/\d{4}/);
    expect(formattedDate).not.toContain("·");
    expect(formattedDate).not.toContain(" — ");
    expect(formatDateTime("not-a-date")).toBe("Invalid date");

    const sameDayWindow = formatTimeWindow(start, sameDayEnd);
    expect(sameDayWindow).toContain("–");
    expect(sameDayWindow).not.toContain("·");
    expect(sameDayWindow).not.toContain(" — ");

    const crossDayWindow = formatTimeWindow(start, nextDayEnd);
    expect(crossDayWindow).toContain("–");
    expect(crossDayWindow).toContain(formatDateTime(start));
    expect(crossDayWindow).toContain(formatDateTime(nextDayEnd));
    expect(formatTimeWindow("bad", sameDayEnd)).toBe("Invalid time window");
  });

  it("slugifies Vietnamese and ASCII category names cleanly", () => {
    expect(slugifyCategoryName("Wellness & Spa")).toBe("wellness-spa");
    expect(slugifyCategoryName("Fitness & Training")).toBe("fitness-training");
    expect(slugifyCategoryName("Gym theo buổi")).toBe("gym-theo-buoi");
    expect(slugifyCategoryName("Đặt phòng đặc biệt 60 phút")).toBe(
      "dat-phong-dac-biet-60-phut",
    );
  });
});
