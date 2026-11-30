import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsNewBody } from "./WhatsNewDialog";
import { saveLocale } from "../../shared/lib/locale";

// The rendering asserts the English catalog. The node environment has no
// localStorage store and falls back to the system language, so the store is
// stubbed and the locale pinned.
const localeStore = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => localeStore.get(key) ?? null,
    setItem: (key: string, value: string) => void localeStore.set(key, value),
    removeItem: (key: string) => void localeStore.delete(key),
  });
  saveLocale("en");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WhatsNewBody", () => {
  it("renders the version notes without the changelog heading", () => {
    const markup = renderToStaticMarkup(
      createElement(WhatsNewBody, { version: "0.19.0" }),
    );

    expect(markup).toContain("whats-new-md");
    expect(markup).toContain("What&#x27;s new in KernelCode 0.19.0");
    expect(markup).not.toContain("## [0.19.0]");
  });

});
