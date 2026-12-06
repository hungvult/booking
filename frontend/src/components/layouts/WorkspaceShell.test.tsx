import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CalendarCheck2 } from "lucide-react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { WorkspaceShell } from "./WorkspaceShell";
import type { WorkspaceShellNavSection } from "./WorkspaceShell";

const TEST_SECTIONS: readonly WorkspaceShellNavSection[] = [
  {
    section: "Self service",
    items: [
      {
        id: "customer",
        label: "Customer bookings",
        to: "/workspace/customer",
        icon: (
          <CalendarCheck2 size={16} strokeWidth={1.75} aria-hidden="true" />
        ),
      },
      {
        id: "other",
        label: "Other page",
        to: "/workspace/other",
        icon: (
          <CalendarCheck2 size={16} strokeWidth={1.75} aria-hidden="true" />
        ),
      },
    ],
  },
];

function renderShell(initialPath = "/workspace/customer") {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<div>Storefront Root</div>} />
        <Route
          element={
            <WorkspaceShell
              sidebarAriaLabel="Test navigation"
              navSections={TEST_SECTIONS}
              pageTitle="Workspace header"
              headerActions={<Link to="/login">Sign in</Link>}
            />
          }
        >
          <Route
            path="/workspace/customer"
            element={<div>Customer Content</div>}
          />
          <Route path="/workspace/other" element={<div>Other Content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("WorkspaceShell", () => {
  it("renders #workspace-sidebar rail, sticky topbar, Back to storefront footer, and max-w-[1040px] main frame", () => {
    renderShell();

    const sidebar = screen.getByRole("complementary", {
      name: "Test navigation",
    });
    expect(sidebar).toHaveAttribute("id", "workspace-sidebar");
    expect(sidebar).toHaveClass("w-[240px]");
    expect(within(sidebar).getByText("Self service")).toBeInTheDocument();
    expect(
      within(sidebar).getByRole("link", { name: "Customer bookings" }),
    ).toHaveAttribute("href", "/workspace/customer");
    expect(
      within(sidebar).getByRole("link", { name: "Back to storefront" }),
    ).toHaveAttribute("href", "/");

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Workspace header")).toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/login");

    const main = screen.getByRole("main");
    expect(main).toHaveClass("min-w-0", "flex-1");
    expect(within(main).getByText("Customer Content")).toBeInTheDocument();
    expect(main.firstElementChild).toHaveClass("max-w-[1040px]");
  });

  it("supports mobile drawer open, Close navigation button, backdrop click, Escape key, and route change closing", async () => {
    const user = userEvent.setup();
    renderShell();

    const openButton = screen.getByRole("button", { name: "Open navigation" });
    const closeButton = screen.getByRole("button", {
      name: "Close navigation",
    });

    expect(openButton).toHaveAttribute("aria-controls", "workspace-sidebar");
    expect(openButton).toHaveAttribute("aria-expanded", "false");

    await user.click(openButton);
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    const backdrop = screen.getByTestId("workspace-drawer-backdrop");
    await user.click(backdrop);
    expect(openButton).toHaveAttribute("aria-expanded", "false");

    await user.click(openButton);
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    await user.click(closeButton);
    expect(openButton).toHaveAttribute("aria-expanded", "false");

    await user.click(openButton);
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(openButton).toHaveAttribute("aria-expanded", "false");

    await user.click(openButton);
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("link", { name: "Other page" }));
    expect(screen.getByText("Other Content")).toBeInTheDocument();
    expect(openButton).toHaveAttribute("aria-expanded", "false");
  });
});
