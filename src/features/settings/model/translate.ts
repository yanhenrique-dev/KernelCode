import { t as enT, type Translate } from "../../../shared/lib/locale";

/**
 * English fallback for the model code, which has no translator at hand when a
 * caller does not pass one.
 */
export const enTranslate: Translate = (key, vars) => enT("en", key, vars);
