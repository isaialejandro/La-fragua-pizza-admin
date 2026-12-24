/**
 * Field validation rules, shared by the app and the design mockups.
 *
 * Each rule takes the raw text a person typed and returns an error code, or
 * null when the value is acceptable. Codes, not sentences: the screen turns a
 * code into a message in the operator's language, so the rules stay the same
 * in every locale.
 *
 * The mockups compile this file to plain JavaScript (see
 * docs/design/mockups/build.py), so a rule changed here changes the mockups too.
 */

export type ErrorCode =
  | "required"
  | "email"
  | "phone"
  | "rfc"
  | "integer"
  | "decimal"
  | "money"
  | "range"
  | "maxLength"
  | "minLength"
  | "time"
  | "date"
  | "dateOrder"
  | "dateFuture"
  | "percent"
  | "slug";

/** A text value is empty once surrounding spaces are removed. */
export function isBlank(value: string): boolean {
  return value.trim() === "";
}

export function required(value: string): ErrorCode | null {
  return isBlank(value) ? "required" : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function email(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  return EMAIL.test(value.trim()) ? null : "email";
}

/** Ten digits, spaces and dashes allowed in between. Mexican numbers. */
export function phone(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  const digits = value.replace(/[\s-]/g, "");
  return /^\d{10}$/.test(digits) ? null : "phone";
}

/** Tax id: 12 characters for a company, 13 for a person. */
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;
export function rfc(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  const v = value.trim().toUpperCase();
  return v.length === 12 || v.length === 13 ? (RFC.test(v) ? null : "rfc") : "rfc";
}

export function integer(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  return /^-?\d+$/.test(value.trim()) ? null : "integer";
}

/** A positive or zero decimal with at most `places` digits after the point. */
export function decimal(value: string, places = 2): ErrorCode | null {
  if (isBlank(value)) return null;
  const v = value.trim();
  const pattern = new RegExp(`^\\d+(\\.\\d{1,${places}})?$`);
  return pattern.test(v) ? null : "decimal";
}

/** A money amount: decimal, up to two places, greater than zero. */
export function money(value: string, max = 1_000_000): ErrorCode | null {
  if (isBlank(value)) return null;
  const err = decimal(value, 2);
  if (err) return "money";
  const n = Number(value.trim());
  return n > 0 && n <= max ? null : "money";
}

/** At most `digits` before the point: a server column's size, checked without a float. */
export function maxWhole(value: string, digits: number): ErrorCode | null {
  const whole = value.trim().replace(/\..*$/, "").replace(/^0+/, "");
  return whole.length > digits ? "range" : null;
}

export function range(value: string, min: number, max: number): ErrorCode | null {
  if (isBlank(value)) return null;
  const n = Number(value.trim());
  if (!Number.isFinite(n)) return "range";
  return n >= min && n <= max ? null : "range";
}

export function percent(value: string, max = 30): ErrorCode | null {
  if (isBlank(value)) return null;
  return integer(value) ?? range(value, 0, max);
}

export function maxLength(value: string, max: number): ErrorCode | null {
  return value.length > max ? "maxLength" : null;
}

export function minLength(value: string, min: number): ErrorCode | null {
  if (isBlank(value)) return null;
  return value.trim().length < min ? "minLength" : null;
}

/** HH:MM, 24-hour clock. */
export function time(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return m ? null : "time";
}

/** A calendar date written YYYY-MM-DD that actually exists (no 31 February). */
export function date(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return "date";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  const real =
    probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
  return real ? null : "date";
}

/** `from` must not be later than `to`. ISO dates or datetimes compare as text. */
export function dateOrder(from: string, to: string): ErrorCode | null {
  if (isBlank(from) || isBlank(to)) return null;
  return from.trim() <= to.trim() ? null : "dateOrder";
}

/** A day something happened: today or earlier. */
export function notFuture(value: string, today: string): ErrorCode | null {
  return dateOrder(value, today) === null ? null : "dateFuture";
}

/** Letters, numbers, hyphens and underscores: Django's SlugField. */
export function slug(value: string): ErrorCode | null {
  if (isBlank(value)) return null;
  return /^[-a-zA-Z0-9_]+$/.test(value) ? null : "slug";
}

/** Spanish wording for each code. The app keeps its own copy in i18n. */
export const MESSAGES: Record<ErrorCode, string> = {
  required: "Este campo es obligatorio.",
  email: "Escribe un correo válido, por ejemplo nombre@correo.com.",
  phone: "Escribe un teléfono de 10 dígitos.",
  rfc: "El RFC debe tener 12 o 13 caracteres válidos.",
  integer: "Escribe un número entero.",
  decimal: "Escribe un número con hasta 2 decimales.",
  money: "Escribe un monto mayor que cero, con hasta 2 decimales.",
  range: "El valor está fuera del rango permitido.",
  maxLength: "El texto es demasiado largo.",
  minLength: "El texto es demasiado corto.",
  time: "Escribe una hora válida, por ejemplo 19:30.",
  date: "Escribe una fecha válida con el formato AAAA-MM-DD.",
  dateOrder: "La fecha de inicio no puede ser posterior a la de fin.",
  dateFuture: "La fecha no puede ser futura.",
  percent: "Escribe un porcentaje entre 0 y 30.",
  slug: "Usa solo letras, números y guiones.",
};
