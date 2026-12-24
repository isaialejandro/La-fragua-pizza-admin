/**
 * The contrast claims in tokens.css, re-computed from the file itself.
 *
 * Every ratio in that file is written as a comment next to the value. A
 * comment is not a guarantee: somebody nudges a hex to taste, the comment
 * stays, and the claim quietly becomes false. This reads the real values and
 * does the arithmetic, so the palette cannot drift out of WCAG 2.2 AA without
 * a red test.
 *
 * Thresholds: 4.5:1 for text, 3:1 for a boundary or a fill that carries
 * meaning -- which is why a status fill is tested at 3 and the word written on
 * it at 4.5.
 */

/// <reference types="node" />
// The reference is scoped to this file on purpose. The app's tsconfig lists no
// node types, and this is the one file that needs them: `?raw` would be
// tidier, but the vitest config sets `css: false`, so a raw CSS import comes
// back as an empty string and every assertion below would silently pass.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(join(HERE, "tokens.css"), "utf8");
/** Layout-only custom properties declared by the component stylesheet. */
const COMPONENT_CSS = readFileSync(join(HERE, "components.css"), "utf8");

/** The custom properties declared inside one selector block. */
function tokensIn(selector: string): Record<string, string> {
  const start = CSS.indexOf(selector);
  if (start === -1) throw new Error(`tokens.css has no ${selector} block`);
  const open = CSS.indexOf("{", start);
  const close = CSS.indexOf("\n}", open);
  const body = CSS.slice(open, close);

  const found: Record<string, string> = {};
  for (const match of body.matchAll(/(--[a-z-]+):\s*(#[0-9a-f]{6})\s*;/g)) {
    const [, name, hex] = match;
    // Both groups are non-optional in the pattern; the guard is for the
    // compiler, which types a capture as possibly undefined.
    if (name && hex) found[name] = hex;
  }
  return found;
}

/** Relative luminance, per WCAG 2.2. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = linear as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const LIGHT = tokensIn(':root,\n[data-mantine-color-scheme="light"]');
const DARK = tokensIn('[data-mantine-color-scheme="dark"]');
/** Every custom property the stylesheet declares, whatever its value -- the
 * colour parser above only reads hexes, and the type scale, spacing, radius
 * and motion tokens are lengths and curves. */
const DECLARED = new Set(
  [...`${CSS}\n${COMPONENT_CSS}`.matchAll(/(--[a-z0-9-]+):/g)]
    .map(([, name]) => name)
    .filter((n): n is string => !!n),
);

/** Every surface a component may put content on. */
const SURFACES = ["--canvas", "--surface", "--surface-raised", "--surface-sunken"] as const;

describe.each([
  ["light", LIGHT],
  ["dark", DARK],
])("the %s palette", (_name, T) => {
  function need(fg: string, bg: string, min: number) {
    const value = ratio(T[fg] as string, T[bg] as string);
    expect(value, `${fg} on ${bg} is ${value.toFixed(2)}:1, needs ${min}:1`).toBeGreaterThanOrEqual(
      min,
    );
  }

  it.each(SURFACES)("reads body text on %s", (surface) => {
    need("--text", surface, 4.5);
  });

  it.each(["--canvas", "--surface", "--surface-raised"] as const)(
    "reads muted text on %s",
    (surface) => {
      need("--text-muted", surface, 4.5);
    },
  );

  it("reads the action colour as a word on the page", () => {
    need("--action", "--canvas", 4.5);
    need("--action", "--surface", 4.5);
  });

  it("reads a button's label on the action colour, hovered or not", () => {
    need("--action-contrast", "--action", 4.5);
    need("--action-contrast", "--action-hover", 4.5);
  });

  it("reads the accent as a word on the page", () => {
    need("--accent", "--canvas", 4.5);
  });

  it.each(["ok", "warn", "err"])("shows the %s fill as a meaningful block", (tone) => {
    need(`--state-${tone}`, "--canvas", 3);
  });

  it.each(["ok", "warn", "err"])("reads the %s fill's own ink on it", (tone) => {
    need(`--state-${tone}-ink`, `--state-${tone}`, 4.5);
  });

  it.each(["ok", "warn", "err"])("reads a %s word on the page", (tone) => {
    need(`--state-${tone}-text`, "--canvas", 4.5);
    need(`--state-${tone}-text`, "--surface", 4.5);
  });

  it.each(SURFACES)("shows an interactive boundary on %s", (surface) => {
    need("--border-interactive", surface, 3);
  });
});

describe("the two themes as one system", () => {
  it("keeps the dark theme dark and the light theme light", () => {
    /** The two themes are the same room under two lights: a dark surface is
     * darker than the text on it, and a light surface is lighter. Asserting the
     * relationship, not the exact hex, lets the palette change without the test
     * being rewritten each time. */
    expect(luminance(DARK["--canvas"] as string)).toBeLessThan(0.05);
    expect(luminance(DARK["--text"] as string)).toBeGreaterThan(0.7);
    expect(luminance(LIGHT["--canvas"] as string)).toBeGreaterThan(0.8);
  });

  it("declares the same token names in both, so no component branches", () => {
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort());
  });
});

describe("the tokens the components actually ask for", () => {
  /** Every `var(--x)` written anywhere under src/. */
  function usedTokens(): Set<string> {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const used = new Set<string>();

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(path);
        } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          for (const [, name] of readFileSync(path, "utf8").matchAll(/var\((--[a-z0-9-]+)\)/g)) {
            if (name) used.add(name);
          }
        }
      }
    };

    walk(root);
    return used;
  }

  it("are all declared in tokens.css or components.css", () => {
    /** A misspelt custom property is silent: the declaration is dropped and
     * the element simply renders without that padding or colour, which is
     * exactly the kind of thing a screenshot review misses. This caught
     * `--space-5`, which never existed. */
    const missing = [...usedTokens()].filter((name) => !DECLARED.has(name)).sort();

    expect(
      missing,
      `used in a component but absent from tokens.css: ${missing.join(", ")}`,
    ).toEqual([]);
  });
});
