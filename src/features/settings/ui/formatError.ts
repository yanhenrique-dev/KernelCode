/**
 * The one way settings UI turns an unknown rejection into display text. Every
 * panel used to spell this out inline; keeping it here makes the error string
 * identical across pages (Error -> message, anything else -> String(value)).
 */
export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
