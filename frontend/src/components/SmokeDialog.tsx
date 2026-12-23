/**
 * A dialog that rises out of a haze and dissolves back into it.
 *
 * The template's one dialog. It stays mounted for the length of its exit, so
 * the animation plays in full, and only then leaves the page. Escape and a click
 * on the backdrop close it; focus goes to the first field on open and returns to
 * whatever opened it on close.
 *
 * Styling is the template's `.scrim` and `.dialog` classes (styles/components.css).
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { useT } from "@/i18n/context";

export interface SmokeDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** The form or content. */
  children: ReactNode;
  /** The buttons, in reading order: the way out first, the confirm last. */
  footer?: ReactNode;
  /** Wider than the default, for a form with two columns. */
  wide?: boolean;
  /** Off for a form: a click past the edge would lose what was typed. */
  dismissOnBackdrop?: boolean;
}

type Phase = "closed" | "opening" | "open" | "closing";

export function SmokeDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
  dismissOnBackdrop = true,
}: SmokeDialogProps) {
  const t = useT();
  const titleId = useId();
  const [phase, setPhase] = useState<Phase>(open ? "opening" : "closed");
  const scrim = useRef<HTMLDivElement>(null);
  // A dialog mounted already open still remembers what opened it.
  const [opener] = useState(() => (open ? document.activeElement : null));
  const returnTo = useRef<HTMLElement | null>(opener instanceof HTMLElement ? opener : null);

  // The phase follows `open` during render (React's pattern for state derived
  // from a prop), so no effect has to set state.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      returnTo.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPhase("opening");
    } else if (phase !== "closed") {
      setPhase("closing");
    }
  }

  // Focus the first field once the dialog is on the page.
  useEffect(() => {
    if (phase !== "opening" || !scrim.current) return;
    const first = scrim.current.querySelector<HTMLElement>(
      "input, select, textarea, button:not([data-close])",
    );
    first?.focus();
  }, [phase]);

  // Escape closes the top dialog only.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      // Dialogs stack: only the one on top answers.
      const scrims = document.querySelectorAll(".scrim:not(.is-closing)");
      if (event.key === "Escape" && scrims[scrims.length - 1] === scrim.current) {
        event.stopPropagation();
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // The end of the exit is the animation's own event, with a timer behind it:
  // an environment that never runs the animation (or reduced motion) must not
  // leave a closed dialog on the page.
  const EXIT_MS = 260;
  const ENTER_MS = 460;
  useEffect(() => {
    if (phase !== "opening" && phase !== "closing") return;
    const id = window.setTimeout(() => finish(), phase === "opening" ? ENTER_MS : EXIT_MS);
    return () => window.clearTimeout(id);
    // `finish` reads the current phase; the timer is rebuilt when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function finish() {
    if (phase === "opening") setPhase("open");
    if (phase === "closing") {
      // Another dialog may have opened meanwhile and taken focus: leave it there.
      const active = document.activeElement;
      if (!active || active === document.body || scrim.current?.contains(active)) {
        returnTo.current?.focus();
      }
      setPhase("closed");
    }
  }

  function onAnimationEnd() {
    finish();
  }

  if (phase === "closed") return null;

  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const state = phase === "closing" ? "is-closing" : phase === "opening" ? "is-opening" : "";

  return (
    <div
      ref={scrim}
      className={`scrim ${state}`.trim()}
      data-reduced={reduce ? "true" : undefined}
      // A leaving dialog takes no more clicks: "Save" cannot be pressed twice.
      inert={phase === "closing"}
      onClick={(event) => {
        if (dismissOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      onAnimationEnd={onAnimationEnd}
    >
      <div
        className={wide ? "dialog wide" : "dialog"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header>
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button
            type="button"
            className="iconbtn"
            data-close
            aria-label={t("action.close")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="body">{children}</div>
        {footer ? <footer>{footer}</footer> : null}
      </div>
    </div>
  );
}
