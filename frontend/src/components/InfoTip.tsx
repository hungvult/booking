import { HelpCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";

interface InfoTipProps {
  label?: string;
  align?: "left" | "right";
  children: ReactNode;
  className?: string;
}

/** Accessible inline `?` disclosure button with hairline popover and outside/Escape dismissal. */
export function InfoTip({
  label = "More information",
  align = "left",
  children,
  className,
}: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        containerRef.current &&
        target instanceof Node &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center ${className ?? ""}`.trim()}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] border border-transparent text-[var(--ink-muted)] hover:border-[var(--border-rule)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
      >
        <HelpCircle size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="region"
          aria-label={label}
          className={`absolute top-full z-30 mt-1.5 w-64 rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-3 text-left text-[13px] leading-[1.45] text-[var(--ink-muted)] ${align === "right" ? "right-0" : "left-0"}`}
        >
          {children}
        </div>
      )}
    </span>
  );
}
