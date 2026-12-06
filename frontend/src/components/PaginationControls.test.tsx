import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaginationControls } from "./PaginationControls";

describe("PaginationControls", () => {
  it("renders tabular page counter and navigates across pages cleanly", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();

    const { rerender } = render(
      <PaginationControls
        page={1}
        totalPages={3}
        totalItems={15}
        itemLabel="services"
        onPageChange={onPageChange}
      />,
    );

    const counter = screen.getByText("Page 1 of 3");
    expect(counter).toHaveClass("tabular-nums");
    expect(screen.getByText("15 services")).toBeInTheDocument();

    const prevButton = screen.getByRole("button", { name: "Previous" });
    const nextButton = screen.getByRole("button", { name: "Next" });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(
      <PaginationControls
        page={3}
        totalPages={3}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("guards zero, negative, or non-finite totalPages safely with disabled controls", () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <PaginationControls
        page={1}
        totalPages={0}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText("Page 0 of 0")).toHaveClass("tabular-nums");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    rerender(
      <PaginationControls
        page={2}
        totalPages={-3}
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText("Page 0 of 0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("clamps out-of-range page when totalPages >= 1", () => {
    const onPageChange = vi.fn();
    render(
      <PaginationControls
        page={9}
        totalPages={4}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText("Page 4 of 4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("renders clean singular item labels when totalItems is 1", () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <PaginationControls
        page={1}
        totalPages={1}
        totalItems={1}
        itemLabel="services"
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText("1 service")).toBeInTheDocument();

    rerender(
      <PaginationControls
        page={1}
        totalPages={1}
        totalItems={1}
        itemLabel="categories"
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText("1 category")).toBeInTheDocument();

    rerender(
      <PaginationControls
        page={1}
        totalPages={1}
        totalItems={1}
        itemLabel="criteria"
        singularItemLabel="criterion"
        onPageChange={onPageChange}
      />,
    );
    expect(screen.getByText("1 criterion")).toBeInTheDocument();
  });
});
