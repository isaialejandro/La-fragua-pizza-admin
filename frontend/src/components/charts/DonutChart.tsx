/**
 * A share-of-total ring.
 *
 * One SVG circle per slice, drawn with `stroke-dasharray` -- the whole chart
 * is four lines of arithmetic, which is cheaper than any library that draws
 * the same ring.
 *
 * Slices are told apart by their legend, which carries the name and the
 * percentage as text. The colours are a convenience, not the information.
 */

import { Group, Stack, Text } from "@mantine/core";

export interface Slice {
  label: string;
  value: number;
  /** Formatted for display. */
  display: string;
}

export interface DonutChartProps {
  slices: readonly Slice[];
  caption: string;
  size?: number;
}

/** Steps of the action hue, darkest first, so neighbours stay distinguishable. */
const SHADES = [
  "var(--action)",
  "color-mix(in srgb, var(--action) 70%, var(--surface-raised))",
  "color-mix(in srgb, var(--action) 45%, var(--surface-raised))",
  "color-mix(in srgb, var(--action) 25%, var(--surface-raised))",
  "var(--border-interactive)",
];

export function DonutChart({ slices, caption, size = 150 }: DonutChartProps) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;

  /** Each slice's start, as a fraction of the ring -- computed up front so
   * the render itself reassigns nothing. */
  const starts = slices.reduce<number[]>(
    (acc, slice, index) => [...acc, (acc[index] ?? 0) + slice.value / total],
    [0],
  );

  return (
    <figure style={{ margin: 0 }}>
      <Group gap="var(--space-6)" wrap="wrap" align="center">
        <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
          {slices.map((slice, index) => {
            const dash = (slice.value / total) * circumference;
            // Start at twelve o'clock and run clockwise.
            const offset = circumference * (0.25 - (starts[index] ?? 0));

            return (
              <circle
                key={slice.label}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={SHADES[index % SHADES.length]}
                strokeWidth="14"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={offset}
                transform="rotate(-90 50 50)"
              />
            );
          })}
        </svg>

        <Stack gap="var(--space-2)" style={{ flex: 1, minWidth: "11rem" }}>
          {slices.map((slice, index) => (
            <Group key={slice.label} justify="space-between" wrap="nowrap" gap="var(--space-3)">
              <Group gap="var(--space-2)" wrap="nowrap">
                <span
                  aria-hidden="true"
                  style={{
                    width: "0.65rem",
                    height: "0.65rem",
                    borderRadius: "2px",
                    background: SHADES[index % SHADES.length],
                  }}
                />
                <Text size="sm">{slice.label}</Text>
              </Group>
              <Text size="sm" fw={600} className="numeric">
                {slice.display}
              </Text>
            </Group>
          ))}
        </Stack>
      </Group>

      <figcaption className="visually-hidden">{caption}</figcaption>
    </figure>
  );
}
