/**
 * A dialog that stays on the page long enough to leave it.
 *
 * Rendering a dialog only while it is open removes it before its exit can play.
 * This keeps it mounted after `hide`, and `round` (used as its `key`) gives the
 * next opening a fresh draft.
 */

import { useCallback, useState } from "react";

export function useDialog<T>() {
  const [state, setState] = useState<{ round: number; open: boolean; value: T | undefined }>({
    round: 0,
    open: false,
    value: undefined,
  });
  const show = useCallback(
    (value?: T) => setState((current) => ({ round: current.round + 1, open: true, value })),
    [],
  );
  const hide = useCallback(() => setState((current) => ({ ...current, open: false })), []);

  return { ...state, show, hide };
}
