/**
 * The template's calendar-only date field (docs/design/BEHAVIOURS.md): shows
 * "24 dic 2026", holds the ISO date, and takes its value from the calendar, so
 * it cannot hold anything typed or pasted.
 *
 * Keys: Enter, Space or the down arrow open it; arrows move by day and week,
 * Page Up and Page Down by month; Enter picks; Escape closes.
 */

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import { useI18n } from "@/i18n/context";
import { addDays, addMonths, monthGrid } from "@/lib/calendar";
import { formatDay } from "@/lib/format";
import { today } from "@/lib/lots";

import { Frame } from "./Field";
import { Icon } from "./icons/Icon";

const MOVES: Record<string, (iso: string) => string> = {
  ArrowLeft: (iso) => addDays(iso, -1),
  ArrowRight: (iso) => addDays(iso, 1),
  ArrowUp: (iso) => addDays(iso, -7),
  ArrowDown: (iso) => addDays(iso, 7),
  PageUp: (iso) => addMonths(iso, -1),
  PageDown: (iso) => addMonths(iso, 1),
};

/** Where there is no top layer (jsdom, old browsers) the calendar stays in the flow:
 * an unshown `popover` element would be invisible there. */
const TOP_LAYER = "showPopover" in HTMLElement.prototype;

/** A Monday, to name the columns from. */
const MONDAY = "2024-01-01";
const GAP = 6;

export interface DateFieldProps {
  label: string;
  /** ISO date, or "" for none. */
  value: string;
  onChange: (value: string) => void;
  /** Days before this one cannot be picked. */
  min?: string;
  /** Days after this one cannot be picked. */
  max?: string;
  required?: boolean;
  error?: string | undefined;
}

export function DateField(props: DateFieldProps) {
  const { label, value, onChange, min, max, required, error } = props;
  const { t, locale } = useI18n();
  // The day the calendar is on; null while it is closed.
  const [cursor, setCursor] = useState<string | null>(null);
  const open = cursor !== null;
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const show = () => setCursor(value || today());

  const blocked = (iso: string) =>
    (min !== undefined && iso < min) || (max !== undefined && iso > max);

  function close() {
    setCursor(null);
    input.current?.focus();
  }

  function pick(iso: string) {
    onChange(iso);
    close();
  }

  // Into the top layer, then below the field, or above it when there is no room.
  const place = useCallback((pop: HTMLDivElement | null) => {
    if (!pop || !input.current) return;
    if (TOP_LAYER) pop.showPopover();
    const field = input.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = pop;
    const below = field.bottom + GAP;
    const top = below + height > window.innerHeight ? field.top - height - GAP : below;
    pop.style.top = `${Math.max(GAP, top)}px`;
    pop.style.left = `${Math.max(GAP, Math.min(field.left, window.innerWidth - width - GAP))}px`;
  }, []);

  useEffect(() => {
    if (cursor) wrap.current?.querySelector<HTMLElement>(`[data-iso="${cursor}"]`)?.focus();
  }, [cursor]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!wrap.current?.contains(event.target as Node)) setCursor(null);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") {
      // The calendar only: the dialog around it stays.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const move = MOVES[event.key];
    if (move && (event.target as HTMLElement).dataset.iso) {
      event.preventDefault();
      // A blocked day cannot take focus, so the keys stop at the edge.
      const next = move(cursor);
      if (!blocked(next)) setCursor(next);
    }
  }

  const monthName = (iso: string) => formatDay(iso, locale, { month: "long", year: "numeric" });
  const fullDay = (iso: string) => formatDay(iso, locale, { dateStyle: "long" });

  return (
    <Frame label={label} error={error} required={required}>
      {(control) => (
        <div ref={wrap} className="datepick" onKeyDown={onKeyDown}>
          <input
            {...control}
            ref={input}
            type="text"
            readOnly
            inputMode="none"
            required={required}
            aria-haspopup="dialog"
            placeholder={t("date.placeholder")}
            value={
              value
                ? formatDay(value, locale, { day: "numeric", month: "short", year: "numeric" })
                : ""
            }
            onClick={show}
            onKeyDown={(event) => {
              if (!open && ["Enter", " ", "ArrowDown"].includes(event.key)) {
                event.preventDefault();
                show();
              }
            }}
          />
          <button
            type="button"
            className="datepick-btn"
            aria-label={`${t("date.open")}: ${label}`}
            aria-expanded={open}
            onClick={() => (open ? close() : show())}
          >
            <Icon name="calendar" />
          </button>

          {cursor ? (
            <div
              ref={place}
              popover={TOP_LAYER ? "manual" : undefined}
              className="datepick-pop"
              role="dialog"
              aria-label={label}
            >
              <div className="datepick-head">
                <button
                  type="button"
                  className="datepick-nav"
                  aria-label={t("date.prev")}
                  onClick={() => setCursor(addMonths(cursor, -1))}
                >
                  ‹
                </button>
                <strong aria-live="polite">{monthName(cursor)}</strong>
                <button
                  type="button"
                  className="datepick-nav"
                  aria-label={t("date.next")}
                  onClick={() => setCursor(addMonths(cursor, 1))}
                >
                  ›
                </button>
              </div>

              <div className="datepick-grid">
                {Array.from({ length: 7 }, (_, index) => (
                  <div key={index} className="dow" aria-hidden="true">
                    {formatDay(addDays(MONDAY, index), locale, { weekday: "narrow" })}
                  </div>
                ))}
                {monthGrid(cursor).map((iso) => (
                  <button
                    key={iso}
                    type="button"
                    data-iso={iso}
                    className={[
                      "datepick-day",
                      iso.slice(0, 7) === cursor.slice(0, 7) ? "" : "is-out",
                      iso === today() ? "is-today" : "",
                    ].join(" ")}
                    aria-label={fullDay(iso)}
                    aria-pressed={iso === value}
                    tabIndex={iso === cursor ? 0 : -1}
                    disabled={blocked(iso)}
                    onClick={() => pick(iso)}
                  >
                    {Number(iso.slice(8))}
                  </button>
                ))}
              </div>

              <div className="datepick-foot">
                <button type="button" disabled={blocked(today())} onClick={() => pick(today())}>
                  {t("date.today")}
                </button>
                <button type="button" onClick={() => pick("")}>
                  {t("date.clear")}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Frame>
  );
}
