/**
 * What a status means, independent of which domain named it.
 *
 * Its own module so that `StatusBadge.tsx` exports a component and nothing
 * else: a file that exports both a component and a value breaks fast refresh,
 * which the `react-refresh/only-export-components` lint rule enforces.
 */
export type Tone = "ok" | "warn" | "err" | "neutral";
