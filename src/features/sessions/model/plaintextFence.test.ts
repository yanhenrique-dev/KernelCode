import { describe, expect, it } from "vitest";
import {
  highlightLanguageFor,
  isPlaintextFence,
  plaintextLooksLikeCode,
} from "./plaintextFence";

const PATH = "/home/next/Downloads/Gerações/OpenScrpy_2.0.0_amd64.AppImage";
const HASH = "2a136d8fd0f2c0a9230ed47bfaa971d3af62b65535581367bd2a98a333f2185efe";

describe("plaintext fences", () => {
  it("keeps data plaintext, whatever the token looks like", () => {
    expect(plaintextLooksLikeCode(PATH)).toBe(false);
    expect(plaintextLooksLikeCode(HASH)).toBe(false);
    expect(plaintextLooksLikeCode("113 MiB")).toBe(false);
    expect(plaintextLooksLikeCode("https://example.com/a/b?c=d")).toBe(false);
  });

  it("still colours pseudocode that landed under a text label", () => {
    expect(plaintextLooksLikeCode("const status = read();")).toBe(true);
    expect(plaintextLooksLikeCode("if (a) { return b; }")).toBe(true);
    expect(plaintextLooksLikeCode("items.map((item) => item.id)")).toBe(true);
  });

  it("gives both blocks of the same message the same treatment", () => {
    // The reported case: one message, one path, one hash, both fenced `text`.
    expect(highlightLanguageFor("text", PATH)).toBe("text");
    expect(highlightLanguageFor("text", HASH)).toBe("text");
  });

  it("keeps the fences that asked for a grammar", () => {
    expect(highlightLanguageFor("rust", "fn main() {}")).toBe("rust");
    expect(highlightLanguageFor("diff", "-a\n+b")).toBe("diff");
  });

  it("names an untagged plaintext fence instead of auto-detecting", () => {
    expect(highlightLanguageFor("", "line one\nline two")).toBe("text");
    expect(highlightLanguageFor("", "const a = 1;")).toBe("js");
  });

  it("reports which fences were labelled plaintext", () => {
    expect(isPlaintextFence("TEXT")).toBe(true);
    expect(isPlaintextFence("plaintext")).toBe(true);
    expect(isPlaintextFence("")).toBe(true);
    expect(isPlaintextFence("ts")).toBe(false);
  });
});
