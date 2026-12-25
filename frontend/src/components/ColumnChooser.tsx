/** Which columns a list shows, and in what order. The first one always stays. */

import { CheckField } from "@/components/Field";
import { useT } from "@/i18n/context";

export interface ColumnChooserProps {
  /** Every column but the fixed first one, in the list's own order. */
  columns: readonly { key: string; label: string }[];
  /** Keys shown, in order. */
  shown: readonly string[];
  onChange: (shown: string[]) => void;
  onReset: () => void;
}

export function ColumnChooser({ columns, shown, onChange, onReset }: ColumnChooserProps) {
  const t = useT();
  const labelOf = (key: string) => columns.find((column) => column.key === key)?.label ?? key;
  const hidden = columns.map((column) => column.key).filter((key) => !shown.includes(key));

  function move(index: number, step: 1 | -1) {
    const target = shown[index + step];
    const moved = shown[index];
    if (target === undefined || moved === undefined) return;
    onChange(shown.map((key, at) => (at === index ? target : at === index + step ? moved : key)));
  }

  return (
    <details className="column-chooser">
      <summary className="btn">{t("columns.title")}</summary>
      <ul>
        {[...shown, ...hidden].map((key, index) => {
          const column = labelOf(key);
          const visible = index < shown.length;
          return (
            <li key={key}>
              <CheckField
                label={column}
                checked={visible}
                onChange={(checked) =>
                  onChange(checked ? [...shown, key] : shown.filter((item) => item !== key))
                }
              />
              {visible ? (
                <span className="column-move">
                  {/* Not `disabled` at the ends: that would drop the keyboard's focus. */}
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={t("columns.up", { column })}
                    aria-disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={t("columns.down", { column })}
                    aria-disabled={index === shown.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn" onClick={onReset}>
        {t("columns.reset")}
      </button>
    </details>
  );
}
