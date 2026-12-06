import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationControlsProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  itemLabel?: string;
  singularItemLabel?: string;
  onPageChange: (nextPage: number) => void;
}

function resolveItemLabel(
  totalItems: number,
  itemLabel: string,
  singularItemLabel?: string,
): string {
  if (totalItems !== 1) {
    return itemLabel;
  }
  if (singularItemLabel) {
    return singularItemLabel;
  }
  if (itemLabel.endsWith("ies")) {
    return `${itemLabel.slice(0, -3)}y`;
  }
  if (
    itemLabel.endsWith("s") &&
    !itemLabel.endsWith("ss") &&
    !itemLabel.endsWith("us")
  ) {
    return itemLabel.slice(0, -1);
  }
  return "result";
}

/** Accessible tabular-nums pagination bar guarding page bounds and empty totals cleanly. */
export function PaginationControls({
  page,
  totalPages,
  totalItems,
  itemLabel = "results",
  singularItemLabel,
  onPageChange,
}: PaginationControlsProps) {
  const safeTotalPages =
    Number.isFinite(totalPages) && totalPages >= 1 ? Math.trunc(totalPages) : 0;
  const hasPages = safeTotalPages >= 1;
  const safePage = Number.isFinite(page) ? Math.trunc(page) : 1;
  const displayPage = hasPages
    ? Math.min(Math.max(1, safePage), safeTotalPages)
    : 0;
  const canGoPrev = hasPages && displayPage > 1;
  const canGoNext = hasPages && displayPage < safeTotalPages;

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <div className="flex items-center gap-3 text-[13px] text-[var(--ink-muted)]">
        {totalItems !== undefined && (
          <span className="tabular-nums font-medium text-[var(--ink-primary)]">
            {totalItems}{" "}
            {resolveItemLabel(totalItems, itemLabel, singularItemLabel)}
          </span>
        )}
        <span className="tabular-nums">
          Page {displayPage} of {safeTotalPages}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canGoPrev}
          onClick={() => onPageChange(displayPage - 1)}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Previous</span>
        </button>

        <button
          type="button"
          disabled={!canGoNext}
          onClick={() => onPageChange(displayPage + 1)}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>Next</span>
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
