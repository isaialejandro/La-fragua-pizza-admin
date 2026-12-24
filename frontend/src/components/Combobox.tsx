/**
 * The template's searchable list (`.combo`, docs/design/BEHAVIOURS.md), for a
 * choice too long to scroll. The server does the searching: the caller gets the
 * settled text and passes back the matching options.
 */

import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";

import { Frame } from "@/components/Field";
import { useT } from "@/i18n/context";

const DEBOUNCE_MS = 300;
/** Below this the trigram index cannot help (docs/specs/base-list.md). */
const MIN_CHARS = 3;

export interface ComboOption {
  value: string;
  label: string;
}

export function Combobox({
  label,
  name,
  required,
  error,
  hint,
  action,
  selectedLabel,
  options,
  searching,
  onSearch,
  onChange,
}: {
  label: string;
  name: string;
  required?: boolean;
  error?: string | undefined;
  hint?: string | undefined;
  action?: ReactNode;
  selectedLabel: string;
  options: readonly ComboOption[];
  /** True while `options` still answer the previous text. */
  searching: boolean;
  onSearch: (text: string) => void;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const listId = useId();
  // null: not typing, so the box shows the chosen record.
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const term = (typed ?? "").trim();
  const query = term.length >= MIN_CHARS ? term : "";
  const tooShort = term !== "" && query === "";

  useEffect(() => {
    const timer = setTimeout(() => onSearch(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, onSearch]);

  // Enter must not choose from a list that has not caught up with the text.
  const [sent, setSent] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSent(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const stale = searching || sent !== query;

  function close() {
    setOpen(false);
    setTyped(null);
  }

  function choose(option: ComboOption) {
    onChange(option.value);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(open ? Math.max(0, Math.min(options.length - 1, active + step)) : 0);
      setOpen(true);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = options[active];
      // Too short to search: the list does not answer what was typed.
      if (option && !stale && !tooShort) choose(option);
    } else if (event.key === "Escape" && open) {
      // Closes the list only, not the dialog around it.
      event.stopPropagation();
      close();
    }
  }

  return (
    <Frame label={label} error={error} hint={hint} required={required}>
      {(control) => {
        const box = (
          <div className="combo">
            <input
              {...control}
              type="text"
              role="combobox"
              autoComplete="off"
              name={name}
              required={required}
              placeholder={t("combo.placeholder")}
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
              value={typed ?? selectedLabel}
              onClick={() => setOpen(true)}
              onChange={(event) => {
                setTyped(event.currentTarget.value);
                setActive(0);
                setOpen(true);
              }}
              onKeyDown={onKeyDown}
              onBlur={close}
            />
            <ul className="combo-list" id={listId} role="listbox" aria-label={label} hidden={!open}>
              {options.map((option, index) => (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // Keeps focus in the box, so the list is still there for the click.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  {option.label}
                </li>
              ))}
              {options.length === 0 && !stale ? (
                <li className="combo-empty" role="presentation">
                  {t("combo.none")}
                </li>
              ) : null}
              {tooShort ? (
                <li className="combo-empty" role="presentation">
                  {t("combo.more", { min: MIN_CHARS })}
                </li>
              ) : null}
            </ul>
          </div>
        );
        return action ? (
          <div className="with-action">
            {box}
            {action}
          </div>
        ) : (
          box
        );
      }}
    </Frame>
  );
}
