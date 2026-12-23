/**
 * How a name is capitalised as it is typed. A thing takes a leading capital, as
 * Spanish writes it ("Aceite de oliva"); a person takes one on every word.
 * Neither changes the length of the text, so the caret can stay where it was.
 */

export function capitalizeFirst(value: string): string {
  return value.replace(/^(\s*)(\p{Ll})/u, (_, space: string, letter: string) => {
    return space + letter.toLocaleUpperCase("es");
  });
}

export function capitalizeWords(value: string): string {
  return value.replace(/(^|\s)(\p{Ll})/gu, (_, space: string, letter: string) => {
    return space + letter.toLocaleUpperCase("es");
  });
}
