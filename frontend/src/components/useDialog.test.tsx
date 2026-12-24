import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useDialog } from "./useDialog";

describe("a dialog that must play its exit", () => {
  it("keeps its round and value while closing, and takes a new round to reopen", () => {
    const { result } = renderHook(() => useDialog<string>());

    act(() => result.current.show("harina"));
    act(() => result.current.hide());

    expect(result.current).toMatchObject({ round: 1, open: false, value: "harina" });

    act(() => result.current.show());
    expect(result.current).toMatchObject({ round: 2, open: true, value: undefined });
  });
});
