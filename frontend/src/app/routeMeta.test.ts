import { describe, expect, it } from "vitest";

import { messages } from "@/i18n/messages";

import { metaFor, ROUTES, SECTION_LABEL, SECTIONS } from "./routeMeta";

describe("metaFor", () => {
  it("finds the screen a path belongs to", () => {
    expect(metaFor("/pos")?.titleKey).toBe("nav.register");
    expect(metaFor("/catalog/ingredients")?.titleKey).toBe("nav.ingredients");
  });

  it("resolves the dashboard only for the root itself", () => {
    expect(metaFor("/")?.path).toBe("/");
  });

  it("prefers the longest match, so a child path is not read as the root", () => {
    /** Every path starts with "/", which must not make everything the dashboard. */
    expect(metaFor("/orders/A-1042")?.titleKey).toBe("nav.orders");
    expect(metaFor("/catalog/categories")?.titleKey).toBe("nav.categories");
  });

  it("returns nothing for a path it does not know", () => {
    expect(metaFor("/nowhere")).toBeUndefined();
  });
});

describe("the route table", () => {
  it("gives every screen a title that exists in both languages", () => {
    for (const route of ROUTES) {
      expect(messages.es[route.titleKey]).toBeTruthy();
      expect(messages.en[route.titleKey]).toBeTruthy();
    }
  });

  it("names every section in both languages", () => {
    for (const section of SECTIONS) {
      expect(messages.es[SECTION_LABEL[section]]).toBeTruthy();
      expect(messages.en[SECTION_LABEL[section]]).toBeTruthy();
    }
  });

  it("puts every screen in a known section", () => {
    for (const route of ROUTES) {
      expect(SECTIONS).toContain(route.section);
    }
  });

  it("has no duplicate paths", () => {
    const paths = ROUTES.map((route) => route.path);

    expect(new Set(paths).size).toBe(paths.length);
  });

  it("never gates a preview screen on a permission the server does not check", () => {
    /** The rule this whole approach rests on: a client-side gate on a codename
     * no endpoint enforces is a security story that is not true. */
    for (const route of ROUTES.filter((candidate) => candidate.preview)) {
      expect(route.permission).toBeUndefined();
    }
  });

  it("gates every real screen on a server-enforced permission", () => {
    for (const route of ROUTES.filter((candidate) => !candidate.preview)) {
      expect(route.permission).toMatch(/^[a-z_]+\.[a-z_]+$/);
    }
  });
});
