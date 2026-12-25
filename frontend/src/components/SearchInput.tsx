/**
 * A search box that does not fire a request per keystroke.
 *
 * Debounced locally and reported upward only when it settles: the value lives
 * in the URL, and pushing every character there would fill the history with
 * "h", "ha", "har" and make Back useless.
 *
 * 300ms is the usual floor for feeling immediate while still batching a word.
 */

import { useEffect, useId, useState } from "react";

import { Icon } from "@/components/icons/Icon";
import { useT } from "@/i18n/context";

const DEBOUNCE_MS = 300;

export interface SearchInputProps {
  /** The committed value, as the URL holds it. */
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  /** Says so while the text is too short for the server to search. */
  minLength?: number;
}

export function SearchInput({ value, placeholder, onChange, minLength = 0 }: SearchInputProps) {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState(value);
  const [lastValue, setLastValue] = useState(value);

  // Follow the URL when it changes from outside -- Back, or a cleared filter
  // set -- without fighting the user's own typing.
  //
  // Adjusted during render rather than in an effect: React re-renders this
  // component immediately with the new state, so nothing renders the stale
  // text, and no second pass reaches the DOM.
  if (value !== lastValue) {
    setLastValue(value);
    setTyped(value);
  }

  useEffect(() => {
    if (typed === value) return;
    const timer = setTimeout(() => onChange(typed), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed, value, onChange]);

  return (
    <div className="field">
      <label htmlFor={id}>{t("filter.search")}</label>
      <div className="search">
        <Icon name="search" size="1.05rem" />
        <input
          id={id}
          type="search"
          placeholder={placeholder}
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
        />
        {typed === "" ? null : (
          <button
            type="button"
            className="search-clear"
            aria-label={t("filter.clear")}
            onClick={() => setTyped("")}
          >
            ×
          </button>
        )}
      </div>
      {typed !== "" && typed.trim().length < minLength ? (
        <span className="hint">{t("combo.more", { min: minLength })}</span>
      ) : null}
    </div>
  );
}
