/**
 * A status, as a chip.
 *
 * Solid fill, with the ink that the token file guarantees against that exact
 * fill -- `--state-warn-ink` is dark on purpose, because white on honey is
 * 1.8:1 and unreadable. One token per job is what keeps that true: the fill,
 * the ink that may be written on it, and the colour for a coloured word are
 * three different values, and this component uses the first two.
 *
 * The dot is a second channel on purpose: colour alone is not a status, and a
 * red chip and a green chip are the same chip to about one man in twelve.
 */

import type { Tone } from "./tone";

const FILL: Record<Tone, string> = {
  ok: "var(--state-ok)",
  warn: "var(--state-warn)",
  err: "var(--state-err)",
  neutral: "var(--surface-sunken)",
};

const INK: Record<Tone, string> = {
  ok: "var(--state-ok-ink)",
  warn: "var(--state-warn-ink)",
  err: "var(--state-err-ink)",
  neutral: "var(--text)",
};

export interface StatusBadgeProps {
  tone: Tone;
  children: string;
}

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.4rem",
        padding: "0.2rem 0.55rem",
        background: FILL[tone],
        color: INK[tone],
        border: tone === "neutral" ? "1px solid var(--border-interactive)" : "none",
        borderRadius: "var(--radius-sm)",
        fontSize: "var(--text-micro)",
        fontWeight: 600,
        letterSpacing: "var(--tracking-wide)",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        lineHeight: 1.6,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: "0.4rem",
          height: "0.4rem",
          borderRadius: "50%",
          background: "currentColor",
          opacity: 0.75,
          flexShrink: 0,
        }}
      />
      {children}
    </span>
  );
}
