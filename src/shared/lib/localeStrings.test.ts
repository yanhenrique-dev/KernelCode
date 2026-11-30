import { describe, expect, it } from "vitest";
import { en, ptBR, type LocaleKey } from "./localeStrings";

describe("localeStrings", () => {
  it("keeps full key parity between en and pt-BR", () => {
    expect(new Set(Object.keys(ptBR))).toEqual(new Set(Object.keys(en)));
  });

  it("keeps placeholders aligned between en and pt-BR", () => {
    const placeholders = (value: string) =>
      [...value.matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1])
        .sort();
    const mismatched = (Object.keys(en) as LocaleKey[]).filter(
      (key) =>
        JSON.stringify(placeholders(en[key])) !==
        JSON.stringify(placeholders(ptBR[key])),
    );
    expect(mismatched).toEqual([]);
  });

  it("holds the English source of truth", () => {
    const key: LocaleKey = "shell.menu.file";
    expect(en[key]).toBe("File");
    expect(en["settings.general.notes.label"]).toBe("Notes");
  });

  it("holds the pt-BR translations", () => {
    const key: LocaleKey = "shell.menu.file";
    expect(ptBR[key]).toBe("Arquivo");
    expect(ptBR["settings.general.notes.label"]).toBe("Notas");
  });
});
