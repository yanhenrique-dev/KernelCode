import {
  loadLocale,
  t as translate,
  type Translate,
} from "../../../shared/lib/locale";

/**
 * Locale-live translator for pure model helpers: the current locale is read on
 * every call, so a language change takes effect without rebuilding the helper.
 * Several model modules used to repeat this two-line adapter locally; keeping
 * one copy means the "resolve at call time" rule cannot be lost by accident.
 */
export const tr: Translate = (key, vars) => translate(loadLocale(), key, vars);
