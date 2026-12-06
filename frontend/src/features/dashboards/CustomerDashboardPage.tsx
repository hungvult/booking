import { formatVnd } from "../../utils/formatters";
import { RoleDashboardShell } from "./RoleDashboardShell";
import type { DashboardActionCard } from "./RoleDashboardShell";

const CUSTOMER_CARDS: readonly DashboardActionCard[] = [
  {
    title: "Browse services",
    description: "Compare prices, durations, and available times.",
    tone: "live",
    statusLabel: "Available",
    to: "/",
    actionLabel: "Browse services",
  },
  {
    title: "Book a time slot",
    description: "Reserve shared seats or a private session.",
    tone: "live",
    statusLabel: "Available",
    to: "/",
    actionLabel: "Browse services",
  },
  {
    title: "My bookings",
    description: "Review upcoming appointments or cancel before start time.",
    tone: "live",
    statusLabel: "Available",
    to: "/customer/bookings",
    actionLabel: "View bookings",
  },
];

const CUSTOMER_NOTES = [
  `Pending bookings cancel free of charge (${formatVnd(0)}).`,
  `Confirmed bookings cancel free at least 24 hours ahead (${formatVnd(0)}).`,
  `Cancelling within 24 hours of start time charges a 50% fee (${formatVnd(75000)} on ${formatVnd(150000)}).`,
];

export function CustomerDashboardPage() {
  return (
    <RoleDashboardShell
      title="Customer workspace"
      subtitle="Browse services and manage your upcoming reservations."
      actionCards={CUSTOMER_CARDS}
      notesTitle="Cancellation rules"
      notesItems={CUSTOMER_NOTES}
    />
  );
}
