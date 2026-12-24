/**
 * Slugs, as the server's SlugField accepts them: lower case, hyphenated,
 * accents folded.
 *
 * Lives here rather than beside the category form so that file exports only a
 * component -- a module that mixes the two breaks Vite's fast refresh.
 */

const MAX_LENGTH = 120;

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_LENGTH);
}
