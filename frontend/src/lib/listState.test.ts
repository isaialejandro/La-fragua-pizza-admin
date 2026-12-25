import { describe, expect, it } from "vitest";

import { INGREDIENT_LIST, STOCK_LIST } from "./listSpecs";
import { toListParams, toListSearch, toListView } from "./listState";

describe("list state in the URL", () => {
  it("reopens a filtered, sorted, shaped list identically", () => {
    const url = {
      page: 3,
      size: 100,
      search: "pan",
      ordering: "-on_hand",
      filter: ["status:in:out,low", "on_hand:range:1.5,", "name_es:contains:a:b"],
      columns: "name_es,status,on_hand",
    };

    expect(toListSearch(toListView(url, STOCK_LIST))).toEqual(url);
  });

  it("drops what nobody could have chosen", () => {
    const view = toListView(
      {
        page: "abc",
        size: 7,
        filter: ["cost:eq:1", "status:regex:x", "on_hand:eq:lots", "category:in:abc", 4],
        columns: "status,nothing",
      },
      STOCK_LIST,
    );

    expect(Object.values(toListSearch(view)).filter(Boolean)).toEqual([]);
    expect(toListParams(view)).toEqual({});
  });

  it.each([
    "updated_at:preset:last_30_days",
    "updated_at:range:2026-01-01,",
    "active:is:false",
    "name_es:empty:",
    "brand:not_in:1,2",
  ])("keeps %s", (filter) => {
    expect(toListView({ filter }, INGREDIENT_LIST).filters).toEqual([filter]);
  });

  it.each(["updated_at:range:,", "updated_at:preset:someday", "active:is:maybe", "name_es:eq: "])(
    "drops %s",
    (filter) => {
      expect(toListView({ filter }, INGREDIENT_LIST).filters).toEqual([]);
    },
  );

  it("always shows the first column, and first", () => {
    expect(toListView({ columns: "status,name_es" }, STOCK_LIST).columns).toEqual([
      "name_es",
      "status",
    ]);
  });
});
