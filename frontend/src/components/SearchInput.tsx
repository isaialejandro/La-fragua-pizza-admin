/**
 * A search box that does not fire a request per keystroke.
 *
 * Debounced locally and reported upward only when it settles: the value lives
 * in the URL, and pushing every character there would fill the history with
 * "h", "ha", "har" and make Back useless.
 *
 * 300ms is the usual floor for feeling immediate while still batching a word.
 */

import { CloseButton, TextInput } from "@mantine/core";
import { useEffect, useState } from "react";

import { useT } from "@/i18n/context";

const DEBOUNCE_MS = 300;

export interface SearchInputProps {
  /** The committed value, as the URL holds it. */
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}

export function SearchInput({ value, placeholder, onChange }: SearchInputProps) {
  const t = useT();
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
    <TextInput
      label={t("filter.search")}
      placeholder={placeholder}
      type="search"
      value={typed}
      onChange={(event) => setTyped(event.currentTarget.value)}
      rightSection={
        typed === "" ? null : (
          <CloseButton aria-label={t("filter.clear")} onClick={() => setTyped("")} />
        )
      }
    />
  );
}
