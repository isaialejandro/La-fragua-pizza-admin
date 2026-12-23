/**
 * Display formatting for values the API sends as strings.
 *
 * The server sends quantities and money as decimal **strings**, because they
 * are `Decimal` in Postgres and a JSON number would hand JavaScript a float.
 * Everything here therefore operates on strings and never calls `Number()`:
 * a 17-digit quantity or a price in cents must survive display unchanged.
 *
 * Its own module rather than living beside the table component, so that file
 * exports only components -- which is what keeps Fast Refresh working, and
 * what the lint rule was pointing at.
 */

/** Add thousands separators to the integer part of a decimal string. */
function groupThousands(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Format a decimal string for display without converting it to a number.
 *
 * Grouping applies to the integer part only, and trailing fractional zeros are
 * trimmed: `"25000.000"` reads as `25,000`, `"0.5000"` as `0.5`.
 *
 * @returns An em dash for an absent value, so a column never renders blank.
 */
export function formatDecimalString(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";

  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole = "0", fraction = ""] = unsigned.split(".");

  const trimmed = fraction.replace(/0+$/, "");

  return `${negative ? "-" : ""}${groupThousands(whole)}${trimmed ? `.${trimmed}` : ""}`;
}

/**
 * Format a money string, always to two decimal places.
 *
 * Truncates rather than rounds the stored precision: the backend keeps four
 * decimal places on a unit cost, and rounding one up for display would make a
 * column of figures stop summing to its own printed total.
 */
export function formatMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";

  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  const cents = `${fraction}00`.slice(0, 2);

  return `${negative ? "-" : ""}$${groupThousands(whole)}.${cents}`;
}

/**
 * A date-only ISO string ("2026-12-20") as people read it. Read as UTC and shown
 * as UTC, so the day never shifts with the browser's time zone.
 */
export function formatDay(
  iso: string,
  locale: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

/**
 * A price per unit: at least cents, and every further place that is not zero.
 * A cost per gram rounded to cents would read $0.02 for $28.55 a kilo.
 */
export function formatUnitMoney(value: string): string {
  const [whole = "0", fraction = ""] = value.split(".");
  const places = fraction.replace(/0+$/, "").padEnd(2, "0");

  return `$${groupThousands(whole)}.${places}`;
}
