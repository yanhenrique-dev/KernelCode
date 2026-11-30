/** Small numeric and whitespace guards shared by composer tokenizers. */

/** True for the ASCII whitespace that ends a composer token. */
export function isSpace(ch: string): boolean {
  return ch === " " || ch === "\n" || ch === "\t" || ch === "\r";
}

/** Keep `value` inside `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
