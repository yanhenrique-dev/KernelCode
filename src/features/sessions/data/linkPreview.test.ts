import { describe, expect, it } from "vitest";
import { parseStandaloneHttpUrl, parseUserMessageLink } from "./linkPreview";

describe("parseStandaloneHttpUrl", () => {
  it("normalizes a standalone web URL for display", () => {
    expect(
      parseStandaloneHttpUrl(
        "  https://www.example.com/docs/start?q=one#intro  ",
      ),
    ).toEqual({
      url: "https://www.example.com/docs/start?q=one#intro",
      host: "example.com",
      displayUrl: "example.com/docs/start?q=one#intro",
    });
  });

  it("keeps a root URL compact", () => {
    expect(parseStandaloneHttpUrl("http://example.com/")?.displayUrl).toBe(
      "example.com",
    );
  });

  it("does not turn prose or credentialed URLs into preview cards", () => {
    expect(
      parseStandaloneHttpUrl("take a look at https://example.com"),
    ).toBeNull();
    expect(
      parseStandaloneHttpUrl("https://person:secret@example.com"),
    ).toBeNull();
    expect(parseStandaloneHttpUrl("file:///tmp/example.html")).toBeNull();
  });
});

describe("parseUserMessageLink", () => {
  it("extracts a URL followed by a comment", () => {
    expect(
      parseUserMessageLink(
        "https://github.com/example/toolkit/pull/226 check this",
      ),
    ).toEqual({
      link: {
        url: "https://github.com/example/toolkit/pull/226",
        host: "github.com",
        displayUrl: "github.com/example/toolkit/pull/226",
        githubWorkItem: {
          kind: "pr",
          repo: "example/toolkit",
          number: 226,
        },
      },
      beforeText: "",
      afterText: " check this",
    });
  });

  it("recognizes GitHub issues and links to a PR subpage", () => {
    expect(
      parseUserMessageLink(
        "https://github.com/acme/widgets/issues/42#issuecomment-1",
      )?.link.githubWorkItem,
    ).toEqual({ kind: "issue", repo: "acme/widgets", number: 42 });
    expect(
      parseUserMessageLink("https://www.github.com/acme/widgets/pull/73/files")
        ?.link.githubWorkItem,
    ).toEqual({ kind: "pr", repo: "acme/widgets", number: 73 });
  });

  it("leaves other GitHub URLs as normal web links", () => {
    expect(
      parseUserMessageLink("https://github.com/acme/widgets/actions")?.link
        .githubWorkItem,
    ).toBeUndefined();
    expect(
      parseUserMessageLink("https://github.com/acme/widgets/issues/0")?.link
        .githubWorkItem,
    ).toBeUndefined();
  });

  it("preserves prose around a URL and drops sentence punctuation", () => {
    const result = parseUserMessageLink(
      "Please review (https://example.com/docs), thanks",
    );
    expect(result?.beforeText).toBe("Please review (");
    expect(result?.afterText).toBe("), thanks");
    expect(result?.link.url).toBe("https://example.com/docs");
  });

  it("returns null when there is no valid web URL", () => {
    expect(parseUserMessageLink("Nothing to preview here")).toBeNull();
  });

  it("keeps balanced brackets and trims only unmatched closings", () => {
    expect(
      parseUserMessageLink("https://example.com/wiki/Foo_(bar)")?.link.url,
    ).toBe("https://example.com/wiki/Foo_(bar)");
    expect(parseUserMessageLink("https://example.com/x[a]")?.link.url).toBe(
      "https://example.com/x[a]",
    );
    expect(parseUserMessageLink("https://example.com/x{a}")?.link.url).toBe(
      "https://example.com/x%7Ba%7D",
    );
    expect(parseUserMessageLink("https://example.com/x))")?.link.url).toBe(
      "https://example.com/x",
    );
  });

  it("strips markdown wrappers and sentence punctuation", () => {
    const result = parseUserMessageLink(
      "See [docs](https://example.com/x), thanks.",
    );
    expect(result?.link.url).toBe("https://example.com/x");
    expect(result?.beforeText).toBe("See [docs](");
    expect(result?.afterText).toBe("), thanks.");
  });

  it("preserves the existing pair-by-pair trim order", () => {
    // The `)` pair runs before `]`, and each pair only trims its own trailing
    // run, so the closings before the final `]` stay in the URL.
    expect(parseUserMessageLink("https://example.com/x)))]")?.link.url).toBe(
      "https://example.com/x)))",
    );
  });
});

describe("parseUserMessageLink — long unmatched bracket runs", () => {
  // 50k closings took ~12s with the old rescan-on-every-character loop; the
  // linear pass needs ~2ms. A 500ms budget still separates the two widely
  // enough to stay stable on a loaded CI machine.
  const BUDGET_MS = 500;

  for (const closing of [")", "]", "}"] as const) {
    it(`trims 50k trailing ${closing} without quadratic rescans`, () => {
      const started = performance.now();
      const result = parseUserMessageLink(
        `https://example.com/x${closing.repeat(50_000)}`,
      );
      const elapsed = performance.now() - started;

      expect(result?.link.url).toBe("https://example.com/x");
      expect(result?.beforeText).toBe("");
      // Trimmed punctuation stays visible after the link, as before.
      expect(result?.afterText).toBe(closing.repeat(50_000));
      expect(elapsed).toBeLessThan(BUDGET_MS);
    });
  }

  it("keeps the prose after a long unmatched run", () => {
    const started = performance.now();
    const result = parseUserMessageLink(
      `https://example.com/x${")".repeat(50_000)} done`,
    );
    const elapsed = performance.now() - started;

    expect(result?.link.url).toBe("https://example.com/x");
    expect(result?.afterText).toBe(`${")".repeat(50_000)} done`);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });
});
