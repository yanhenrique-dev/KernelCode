import { useCallback, useSyncExternalStore } from "react";
import { en, ptBR, type LocaleKey } from "./localeStrings";

export type { LocaleKey };

/** UI languages the app ships with. */
export type Locale = "en" | "pt-BR";

/** What the user chose: a fixed language or the system language. */
export type LocalePreference = "system" | Locale;

export const LOCALE_SYSTEM = "system" as const;

export const LOCALE_DEFAULT: Locale = "en";

export const LOCALE_KEY = "kernelcode.locale";

export const LOCALE_CHANGE_EVENT = "kernelcode:localechange";

const LOCALE_AUTOMATIC_MIGRATION_KEY = "kernelcode.locale.automaticMigrated";

function normalizeLocale(value: unknown): Locale | null {
  return value === "en" || value === "pt-BR" ? value : null;
}

function normalizePreference(value: unknown): LocalePreference | null {
  if (value === LOCALE_SYSTEM) return LOCALE_SYSTEM;
  return normalizeLocale(value);
}

/**
 * Resolve the OS language once. Portuguese variants (pt-BR, pt-PT, …) map to
 * pt-BR; every other language falls back to English.
 */
export function detectLocale(): Locale {
  if (typeof navigator === "undefined") return LOCALE_DEFAULT;
  const languages = [
    navigator.language,
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
  ].filter(
    (value): value is string =>
      typeof value === "string" && value.length > 0,
  );
  return languages.some((value) => value.toLowerCase().startsWith("pt"))
    ? "pt-BR"
    : LOCALE_DEFAULT;
}

export function resolveLocale(preference: LocalePreference): Locale {
  return preference === LOCALE_SYSTEM ? detectLocale() : preference;
}

export function loadLocalePreference(): LocalePreference {
  try {
    const stored = normalizePreference(localStorage.getItem(LOCALE_KEY));
    if (stored) return stored;
  } catch {
    // private mode / quota
  }
  return LOCALE_SYSTEM;
}

export function loadLocale(): Locale {
  return resolveLocale(loadLocalePreference());
}

function storeLocalePreference(value: LocalePreference) {
  try {
    localStorage.setItem(LOCALE_KEY, value);
  } catch {
    // private mode / quota
  }
}

export function saveLocale(value: Locale): Locale {
  // Saves the choice, then applies it: one call swaps every translated view.
  const next = normalizeLocale(value) ?? LOCALE_DEFAULT;
  storeLocalePreference(next);
  applyLocale(next);
  return next;
}

export function saveLocalePreference(
  value: LocalePreference,
): LocalePreference {
  const next = normalizePreference(value) ?? LOCALE_SYSTEM;
  storeLocalePreference(next);
  applyLocale(resolveLocale(next));
  return next;
}

let localeBroadcast: BroadcastChannel | null = null;

function broadcastLocale(locale: Locale) {
  try {
    localeBroadcast ??= new BroadcastChannel(LOCALE_CHANGE_EVENT);
    localeBroadcast.postMessage(locale);
  } catch {
    // channels unavailable; localStorage still persists the choice
  }
}

/** Mirrors `document.lang` to assistive tech and wakes every subscriber. */
export function applyLocale(value: Locale): Locale {
  const next = normalizeLocale(value) ?? LOCALE_DEFAULT;
  if (typeof document !== "undefined") {
    document.documentElement.lang = next;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<Locale>(LOCALE_CHANGE_EVENT, { detail: next }),
    );
  }
  broadcastLocale(next);
  return next;
}

export function initLocale(): Locale {
  try {
    const stored = normalizePreference(localStorage.getItem(LOCALE_KEY));
    const migrated =
      localStorage.getItem(LOCALE_AUTOMATIC_MIGRATION_KEY) === "1";
    if (!stored) {
      localStorage.setItem(LOCALE_KEY, LOCALE_SYSTEM);
    } else if (
      !migrated &&
      stored !== LOCALE_SYSTEM &&
      stored === detectLocale()
    ) {
      // Older builds pinned the detected language on first run. If it still
      // matches the OS, adopt automatic mode so later OS changes apply.
      localStorage.setItem(LOCALE_KEY, LOCALE_SYSTEM);
    }
    localStorage.setItem(LOCALE_AUTOMATIC_MIGRATION_KEY, "1");
  } catch {
    // private mode / quota
  }
  return applyLocale(loadLocale());
}

export function subscribeLocale(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LOCALE_CHANGE_EVENT, onStoreChange);
  // The browser announces OS language changes. In system mode this re-resolves
  // the preference and swaps every translated view.
  const onSystemLanguageChange = () => {
    if (
      loadLocalePreference() === LOCALE_SYSTEM &&
      typeof document !== "undefined"
    ) {
      document.documentElement.lang = loadLocale();
    }
    onStoreChange();
  };
  window.addEventListener("languagechange", onSystemLanguageChange);
  if (typeof BroadcastChannel === "undefined") {
    return () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onStoreChange);
      window.removeEventListener("languagechange", onSystemLanguageChange);
    };
  }
  const crossWindow = new BroadcastChannel(LOCALE_CHANGE_EVENT);
  crossWindow.onmessage = (event: MessageEvent<Locale>) => {
    if (event.data === "en" || event.data === "pt-BR") {
      onStoreChange();
    }
  };
  return () => {
    window.removeEventListener(LOCALE_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("languagechange", onSystemLanguageChange);
    crossWindow.close();
  };
}

export function getIntlLocale(locale: Locale = loadLocale()): string {
  return locale === "pt-BR" ? "pt-BR" : "en-US";
}

export type Translate = (
  key: LocaleKey,
  vars?: Record<string, string | number>,
) => string;

export const STRINGS: Record<Locale, Record<LocaleKey, string>> = {
  en,
  "pt-BR": ptBR,
};

/** Empty-session copy stays re-exported here for existing callers. */
export {
  EMPTY_GREETING_COUNT,
  pickEmptyGreetingIndex,
  emptyGreetingKey,
} from "./emptyGreeting";

export function t(
  locale: Locale,
  key: LocaleKey,
  vars?: Record<string, string | number>,
): string {
  const template = STRINGS[locale][key] ?? STRINGS.en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  );
}

export function useLocale(): { locale: Locale; t: Translate } {
  const locale = useSyncExternalStore(subscribeLocale, loadLocale, () =>
    LOCALE_DEFAULT,
  );
  // The translator only changes with the locale. A fresh closure on every
  // render would invalidate every memo and effect that lists `t`, and would
  // leave the ones that skip it reading a stale language.
  const translate = useCallback<Translate>(
    (key, vars) => t(locale, key, vars),
    [locale],
  );
  return { locale, t: translate };
}
