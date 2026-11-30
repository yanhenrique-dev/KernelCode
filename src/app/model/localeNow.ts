import { loadLocale, t as tStatic } from "../../shared/lib/locale";

/** Translate with the locale currently loaded on the host side. */
export const trNow = (
  key: Parameters<typeof tStatic>[1],
  vars?: Record<string, string | number>,
) => tStatic(loadLocale(), key, vars);
