/** True when the text has at least one non-space, non-punctuation character. */
export function hasReadableText(text: string): boolean {
  return /[^\s\p{P}]/u.test(text);
}
