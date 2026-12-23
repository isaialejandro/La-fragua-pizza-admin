/**
 * A share-of-total ring: one SVG circle per slice, drawn with
 * `stroke-dasharray`.
 *
 * Slices are told apart by their legend, which carries the name and the figure
 * as text. The colours (`.slice-1` to `.slice-5`) are a convenience.
 */

export interface Slice {
  label: string;
  value: number;
  /** Formatted for display. */
  display: string;
}

export interface DonutChartProps {
  slices: readonly Slice[];
  caption: string;
}

const SHADES = 5;
const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function DonutChart({ slices, caption }: DonutChartProps) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  /** Each slice's start, as a fraction of the ring. */
  const starts = slices.reduce<number[]>(
    (acc, slice, index) => [...acc, (acc[index] ?? 0) + slice.value / total],
    [0],
  );
  const shade = (index: number) => `slice-${(index % SHADES) + 1}`;

  return (
    <figure className="chart donut">
      <svg className="donut-ring" viewBox="0 0 100 100" aria-hidden="true">
        {slices.map((slice, index) => {
          const dash = (slice.value / total) * CIRCUMFERENCE;
          return (
            <circle
              key={slice.label}
              className={shade(index)}
              cx="50"
              cy="50"
              r={RADIUS}
              strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
              // Start at twelve o'clock and run clockwise.
              strokeDashoffset={CIRCUMFERENCE * (0.25 - (starts[index] ?? 0))}
              transform="rotate(-90 50 50)"
            />
          );
        })}
      </svg>

      <ul className="donut-legend">
        {slices.map((slice, index) => (
          <li key={slice.label}>
            <i className={shade(index)} aria-hidden="true" />
            <span>{slice.label}</span>
            <b className="num">{slice.display}</b>
          </li>
        ))}
      </ul>

      <figcaption className="visually-hidden">{caption}</figcaption>
    </figure>
  );
}
