/**
 * A column chart, drawn by hand: a `map` over SVG rectangles, so no charting
 * library and no second palette.
 *
 * The picture is hidden from assistive technology; the same figures are in the
 * table under it, which anyone can open.
 */

import { useT } from "@/i18n/context";

export interface Bar {
  /** The axis label, already translated. */
  label: string;
  value: number;
  /** Formatted for display -- the component does no formatting. */
  display: string;
}

export interface BarChartProps {
  bars: readonly Bar[];
  /** Names the figure's table. */
  caption: string;
  categoryHeader: string;
  valueHeader: string;
}

export function BarChart({ bars, caption, categoryHeader, valueHeader }: BarChartProps) {
  const t = useT();
  const peak = Math.max(...bars.map((bar) => bar.value), 1);
  const slot = 100 / Math.max(bars.length, 1);

  return (
    <figure className="chart">
      <svg className="columns" aria-hidden="true">
        {bars.map((bar, index) => {
          const height = Math.max((bar.value / peak) * 100, 1.5);
          return (
            <rect
              key={bar.label}
              className={bar.value === peak ? "bar peak" : "bar"}
              x={`${(index + 0.07) * slot}%`}
              y={`${100 - height}%`}
              width={`${slot * 0.86}%`}
              height={`${height}%`}
            >
              <title>{`${bar.label}: ${bar.display}`}</title>
            </rect>
          );
        })}
      </svg>

      <div className="chart-axis" aria-hidden="true">
        {bars.map((bar) => (
          <span key={bar.label}>{bar.label}</span>
        ))}
      </div>

      <details>
        <summary className="hint">{t("reports.asTable")}</summary>
        <div className="tbl-wrap">
          <table className="tbl" aria-label={caption}>
            <thead>
              <tr>
                <th>{categoryHeader}</th>
                <th className="r">{valueHeader}</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((bar) => (
                <tr key={bar.label}>
                  <td data-label={categoryHeader}>{bar.label}</td>
                  <td data-label={valueHeader} className="r num">
                    {bar.display}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
