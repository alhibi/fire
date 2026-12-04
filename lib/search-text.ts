/** Arabic-aware folding used by both the client and the D1 catalog. */
export function foldSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchTerms(value: string): string[] {
  return Array.from(
    new Set(
      foldSearch(value)
        .split(/\s+/)
        .map((term) => term.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
        .filter((term) => term.length > 0),
    ),
  ).slice(0, 6);
}

/** Keep user input from turning into SQL LIKE wildcards. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}
