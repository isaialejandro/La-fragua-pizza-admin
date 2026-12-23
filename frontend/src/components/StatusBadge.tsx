/**
 * A status, as a chip.
 *
 * Styled by the template's `.tag` classes: a solid fill, with the ink that the token file guarantees against that exact
 * fill -- `--state-warn-ink` is dark on purpose, because white on honey is
 * 1.8:1 and unreadable. One token per job is what keeps that true: the fill,
 * the ink that may be written on it, and the colour for a coloured word are
 * three different values, and this component uses the first two.
 *
 * The dot is a second channel on purpose: colour alone is not a status, and a
 * red chip and a green chip are the same chip to about one man in twelve.
 */

import type { Tone } from "./tone";

export interface StatusBadgeProps {
  tone: Tone;
  children: string;
}

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return <span className={`tag ${tone}`}>{children}</span>;
}
