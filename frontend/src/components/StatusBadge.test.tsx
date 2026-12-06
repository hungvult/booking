import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "./StatusBadge";
import type { StatusBadgeValue } from "./StatusBadge";

describe("StatusBadge", () => {
  const cases: ReadonlyArray<{
    status: StatusBadgeValue;
    label: string;
    expectedClass: string;
  }> = [
    { status: "OPEN", label: "Open", expectedClass: "text-[var(--accent)]" },
    {
      status: "ACTIVE",
      label: "Active",
      expectedClass: "text-[var(--accent)]",
    },
    {
      status: "CONFIRMED",
      label: "Confirmed",
      expectedClass: "text-[var(--accent)]",
    },
    {
      status: "PENDING",
      label: "Pending",
      expectedClass: "text-[var(--ochre)]",
    },
    {
      status: "REJECTED",
      label: "Rejected",
      expectedClass: "text-[var(--brick)]",
    },
    {
      status: "DISABLED",
      label: "Disabled",
      expectedClass: "text-[var(--brick)]",
    },
    {
      status: "FULL",
      label: "Full",
      expectedClass: "text-[var(--ink-muted)]",
    },
    {
      status: "INACTIVE",
      label: "Inactive",
      expectedClass: "text-[var(--ink-muted)]",
    },
    {
      status: "CANCELLED",
      label: "Cancelled",
      expectedClass: "text-[var(--ink-muted)]",
    },
    {
      status: "COMPLETED",
      label: "Completed",
      expectedClass: "text-[var(--ink-primary)]",
    },
    {
      status: "SHARED_ONLY",
      label: "Shared only",
      expectedClass: "text-[var(--ink-primary)]",
    },
    {
      status: "EXCLUSIVE_ONLY",
      label: "Exclusive only",
      expectedClass: "text-[var(--accent)]",
    },
    {
      status: "BOTH",
      label: "Shared or exclusive",
      expectedClass: "text-[var(--ink-primary)]",
    },
  ];

  it.each(cases)(
    "renders $status as a 9999px non-monospace pill with $label",
    ({ status, label, expectedClass }) => {
      render(<StatusBadge status={status} />);

      const badge = screen.getByText(label);
      expect(badge).toHaveClass("rounded-full");
      expect(badge).toHaveClass(expectedClass);
      expect(badge.className).not.toContain("font-mono");
      expect(badge.className).not.toContain("uppercase");
    },
  );
});
