import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { InfoTip } from "./InfoTip";

describe("InfoTip", () => {
  it("toggles accessible popover on click and closes on Escape or outside click", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <InfoTip label="Booking fee info">
          Free if you cancel 24 hours ahead.
        </InfoTip>
        <button type="button">Outside target</button>
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "Booking fee info" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByText("Free if you cancel 24 hours ahead."),
    ).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByText("Free if you cancel 24 hours ahead.");
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveClass("rounded-[6px]", "border");
    expect(panel.className).not.toContain("shadow");

    await user.keyboard("{Escape}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByText("Free if you cancel 24 hours ahead."),
    ).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("button", { name: "Outside target" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByText("Free if you cancel 24 hours ahead."),
    ).not.toBeInTheDocument();
  });

  it("toggles closed when trigger is clicked a second time", async () => {
    const user = userEvent.setup();
    render(<InfoTip>Helpful note.</InfoTip>);

    const trigger = screen.getByRole("button", { name: "More information" });
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Helpful note.")).toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Helpful note.")).not.toBeInTheDocument();
  });

  it("aligns popover left by default and right when align='right'", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <InfoTip label="Left aligned">Left content</InfoTip>
        <InfoTip label="Right aligned" align="right">
          Right content
        </InfoTip>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Left aligned" }));
    expect(screen.getByRole("region", { name: "Left aligned" })).toHaveClass(
      "left-0",
    );

    await user.click(screen.getByRole("button", { name: "Right aligned" }));
    const rightPanel = screen.getByRole("region", { name: "Right aligned" });
    expect(rightPanel).toHaveClass("right-0");
    expect(rightPanel.className).not.toContain("left-0");
  });
});
