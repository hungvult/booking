import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ApiErrorBanner } from "./ApiErrorBanner";

describe("ApiErrorBanner", () => {
  it("renders message in role=alert with status and code inside closed-by-default Details disclosure", async () => {
    const user = userEvent.setup();
    render(
      <ApiErrorBanner
        error={{
          statusCode: 409,
          code: "EMAIL_ALREADY_EXISTS",
          message: "Email already exists",
          details: ["Try signing in instead."],
        }}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Email already exists");
    expect(alert).toHaveTextContent("Try signing in instead.");
    expect(alert).toHaveTextContent("EMAIL_ALREADY_EXISTS");
    expect(alert.textContent).not.toContain("HTTP 409");

    const summary = within(alert).getByText("Details");
    const detailsEl = summary.closest("details");
    expect(detailsEl).not.toBeNull();
    expect(detailsEl).not.toHaveAttribute("open");

    await user.click(summary);
    expect(detailsEl).toHaveAttribute("open");
    expect(within(detailsEl!).getByText("Status 409")).toHaveClass(
      "tabular-nums",
    );
    expect(within(detailsEl!).getByText("EMAIL_ALREADY_EXISTS")).toHaveClass(
      "tabular-nums",
    );
  });

  it("handles null statusCode without rendering a status label", () => {
    render(
      <ApiErrorBanner
        error={{
          statusCode: null,
          code: "NETWORK_ERROR",
          message:
            "Unable to connect to the booking service. Please try again.",
          details: [],
        }}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("NETWORK_ERROR");
    expect(alert.textContent).not.toContain("Status ");
  });
});
