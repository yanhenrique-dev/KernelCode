import {
  loadLocale,
  t as translate,
  type LocaleKey,
} from "../../../shared/lib/locale";

/**
 * Harness errors surface in the transcript, so they follow the app language
 * instead of staying in English.
 */
export function harnessMessage(
  key: LocaleKey,
  vars?: Record<string, string | number>,
): string {
  return translate(loadLocale(), key, vars);
}
