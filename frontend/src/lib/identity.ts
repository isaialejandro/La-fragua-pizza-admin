/** Identities minted here, so a device can name what it creates before the server answers. */

const STORED = "lafragua.device";

/** A version 4 UUID. `crypto.randomUUID` is missing on a tablet that opens the shop over HTTP. */
export function newUuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte, index) => {
    const marked = index === 6 ? (byte & 0x0f) | 0x40 : index === 8 ? (byte & 0x3f) | 0x80 : byte;
    return marked.toString(16).padStart(2, "0");
  }).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

let current: string | undefined;

/**
 * This browser's own id, which the server turns into the folio's prefix (T2-00042).
 * Clearing the browser's data makes it a new device with the next number.
 */
export function deviceId(): string {
  if (current) return current;
  try {
    current = localStorage.getItem(STORED) ?? newUuid();
    localStorage.setItem(STORED, current);
  } catch {
    // Storage is blocked: the id lasts until the page is reloaded.
    current ??= newUuid();
  }
  return current;
}
