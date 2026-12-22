/**
 * A column chart, drawn by hand.
 *
 * A charting library is 50-150 kB for what is, at this size, a `map` over
 * rectangles. It also tends to arrive with its own colour opinions, which is
 * how a design system quietly acquires a second palette.
 *
 * The picture is hidden from assistive technology and the same numbers are
 * given as a table underneath it, visually hidden. A chart with an
 * `aria-label` that says "sales by hour" tells a screen reader user the title
 * and withholds the data; this gives them the data.
 */

import { Stack, Text } from "@mantine/core";

export interface Bar {
  /** The axis label, already translated. */
  label: string;
  value: number;
  /** Formatted for display -- the component does no formatting. */
  display: string;
}

export interface BarChartProps {
  bars: readonly Bar[];
  /** Names the figure for the screen-reader table's caption. */
  caption: string;
  /** Column header for the value side of that table. */
  valueHeader: string;
  height?: number;
}

export function BarChart({ bars, caption, valueHeader, height = 200 }: BarChartProps) {
  const peak = Math.max(...bars.map((bar) => bar.value), 1);

  return (
    <figure style={{ margin: 0 }}>
      <Stack gap="var(--space-2)">
        <div
          aria-hidden="true"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
            alignItems: "end",
            gap: "var(--space-1)",
            height,
          }}
        >
          {bars.map((bar) => (
            <div
              key={bar.label}
              title={`${bar.label}: ${bar.display}`}
              style={{
                height: `${Math.max((bar.value / peak) * 100, 1.5)}%`,
                background:
                  bar.value === peak
                    ? "var(--action)"
                    : "color-mix(in srgb, var(--action) 45%, transparent)",
                borderRadius: "var(--radius-sm) var(--radius-sm) 0 0",
                transition: "height var(--duration-enter) var(--ease-out)",
              }}
            />
          ))}
        </div>

        <div
          aria-hidden="true"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
            gap: "var(--space-1)",
            borderTop: "1px solid var(--border)",
            paddingTop: "var(--space-2)",
          }}
        >
          {bars.map((bar) => (
            <Text key={bar.label} size="xs" c="dimmed" ta="center" style={{ overflow: "hidden" }}>
              {bar.label}
            </Text>
          ))}
        </div>
      </Stack>

      <table className="visually-hidden">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{caption}</th>
            <th scope="col">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.label}>
              <th scope="row">{bar.label}</th>
              <td>{bar.display}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
