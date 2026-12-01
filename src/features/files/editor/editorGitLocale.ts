import { loadLocale, t as translate } from "../../../shared/lib/locale";

export const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);
