// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_GREETING_COUNT,
  LOCALE_KEY,
  LOCALE_SYSTEM,
  detectLocale,
  emptyGreetingKey,
  getIntlLocale,
  initLocale,
  loadLocale,
  loadLocalePreference,
  pickEmptyGreetingIndex,
  resolveLocale,
  saveLocale,
  saveLocalePreference,
  t,
} from "./locale";

const MIGRATION_KEY = "kernelcode.locale.automaticMigrated";

function stubNavigator(language: string, languages: string[] = [language]) {
  vi.stubGlobal("navigator", { language, languages });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("detectLocale", () => {
  it("maps any Portuguese variant to pt-BR", () => {
    stubNavigator("pt-PT", ["pt-PT", "en-US"]);
    expect(detectLocale()).toBe("pt-BR");
  });

  it("falls back to English for every other language", () => {
    stubNavigator("fr-FR", ["fr-FR"]);
    expect(detectLocale()).toBe("en");
    stubNavigator("en-GB", ["en-GB"]);
    expect(detectLocale()).toBe("en");
  });
});

describe("resolveLocale", () => {
  it("keeps a fixed preference and resolves the system one", () => {
    stubNavigator("pt-BR");
    expect(resolveLocale("en")).toBe("en");
    expect(resolveLocale(LOCALE_SYSTEM)).toBe("pt-BR");
  });
});

describe("preference storage", () => {
  it("reports the system preference when storage is empty or invalid", () => {
    expect(loadLocalePreference()).toBe(LOCALE_SYSTEM);
    localStorage.setItem(LOCALE_KEY, "de-DE");
    expect(loadLocalePreference()).toBe(LOCALE_SYSTEM);
  });

  it("saves a language and mirrors it on the document", () => {
    expect(saveLocale("pt-BR")).toBe("pt-BR");
    expect(localStorage.getItem(LOCALE_KEY)).toBe("pt-BR");
    expect(document.documentElement.lang).toBe("pt-BR");
    expect(loadLocale()).toBe("pt-BR");
  });

  it("saves the system preference and resolves it for the document", () => {
    stubNavigator("pt-BR");
    expect(saveLocalePreference(LOCALE_SYSTEM)).toBe(LOCALE_SYSTEM);
    expect(localStorage.getItem(LOCALE_KEY)).toBe(LOCALE_SYSTEM);
    expect(document.documentElement.lang).toBe("pt-BR");
  });

  it("stores English when given an unknown locale", () => {
    expect(saveLocale("xx" as never)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("initLocale", () => {
  it("adopts automatic mode when an older build pinned the detected language", () => {
    stubNavigator("en-US");
    localStorage.setItem(LOCALE_KEY, "en");
    expect(initLocale()).toBe("en");
    expect(localStorage.getItem(LOCALE_KEY)).toBe(LOCALE_SYSTEM);
    expect(localStorage.getItem(MIGRATION_KEY)).toBe("1");
  });

  it("keeps a choice that differs from the detected language", () => {
    stubNavigator("en-US");
    localStorage.setItem(LOCALE_KEY, "pt-BR");
    expect(initLocale()).toBe("pt-BR");
    expect(localStorage.getItem(LOCALE_KEY)).toBe("pt-BR");
  });

  it("does not migrate twice", () => {
    stubNavigator("en-US");
    localStorage.setItem(LOCALE_KEY, "en");
    localStorage.setItem(MIGRATION_KEY, "1");
    expect(initLocale()).toBe("en");
    expect(localStorage.getItem(LOCALE_KEY)).toBe("en");
  });
});

describe("getIntlLocale", () => {
  it("formats both shipped languages for Intl", () => {
    expect(getIntlLocale("pt-BR")).toBe("pt-BR");
    expect(getIntlLocale("en")).toBe("en-US");
  });
});

describe("empty greeting", () => {
  it("keeps the random index inside the shipped range", () => {
    expect(pickEmptyGreetingIndex(() => 0)).toBe(0);
    expect(pickEmptyGreetingIndex(() => 0.999)).toBe(EMPTY_GREETING_COUNT - 1);
    expect(pickEmptyGreetingIndex(() => 1)).toBe(EMPTY_GREETING_COUNT - 1);
  });

  it("builds the project and generic keys, clamped to the range", () => {
    expect(emptyGreetingKey(0, "kernel")).toBe("session.empty.greeting.1");
    expect(emptyGreetingKey(2, null)).toBe("session.empty.greeting.3.generic");
    expect(emptyGreetingKey(99, "kernel")).toBe(
      `session.empty.greeting.${EMPTY_GREETING_COUNT}`,
    );
  });
});

describe("t", () => {
  it("interpolates variables in both languages", () => {
    expect(t("en", "app.file.close_unsaved", { name: "a.ts" })).toBe(
      "Close a.ts without saving?",
    );
    expect(t("pt-BR", "app.file.close_unsaved", { name: "a.ts" })).toBe(
      "Fechar a.ts sem salvar?",
    );
  });

  it("returns the template untouched when no variables are passed", () => {
    expect(t("en", "app.file.close_unsaved")).toBe(
      "Close {name} without saving?",
    );
  });

  it("leaves placeholders it has no value for alone", () => {
    expect(t("en", "app.file.close_unsaved", { other: "x" })).toBe(
      "Close {name} without saving?",
    );
  });
});
