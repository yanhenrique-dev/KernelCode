import { describe, expect, it } from "vitest";
import { fuzzyMatch, scorePath } from "./fuzzy";

describe("fuzzyMatch", () => {
  it("treats an empty or blank query as a match with no positions", () => {
    expect(fuzzyMatch("", "KernelCode")).toEqual({ score: 0, positions: [] });
    expect(fuzzyMatch("   ", "KernelCode")).toEqual({ score: 0, positions: [] });
  });

  it("returns the indexes of a sparse subsequence", () => {
    expect(fuzzyMatch("kc", "KernelCode")?.positions).toEqual([0, 6]);
  });

  it("rejects a query that is not a subsequence", () => {
    expect(fuzzyMatch("zz", "KernelCode")).toBeNull();
    expect(fuzzyMatch("kcn", "KernelCode")).toBeNull();
  });

  it("scores a consecutive run above the same letters scattered without breaks", () => {
    const tight = fuzzyMatch("code", "code");
    const scattered = fuzzyMatch("code", "cXoXdXe");
    expect(tight).not.toBeNull();
    expect(scattered).not.toBeNull();
    expect(tight!.score).toBeGreaterThan(scattered!.score);
  });

  it("adds the separator bonus when the match starts a segment", () => {
    const afterSlash = fuzzyMatch("d", "x/d");
    const plain = fuzzyMatch("d", "xxd");
    expect(afterSlash!.positions).toEqual([2]);
    expect(afterSlash!.score).toBe(plain!.score + 14);
  });

  it("rewards a camelCase boundary over the same letters lowercased", () => {
    const camel = fuzzyMatch("co", "KernelCode");
    const flat = fuzzyMatch("co", "kernelcode");
    expect(camel!.positions).toEqual([6, 7]);
    expect(camel!.score).toBe(flat!.score + 10);
  });

  it("rewards the start of the text over the same letter in the middle", () => {
    expect(fuzzyMatch("a", "abc")!.score).toBeGreaterThan(
      fuzzyMatch("a", "xbca")!.score,
    );
  });

  it("requires every token of a multi-word query", () => {
    const hit = fuzzyMatch("krn cod", "KernelCode");
    expect(hit?.positions).toEqual([0, 2, 3, 6, 7, 8]);
    expect(hit!.positions).toEqual([...hit!.positions].sort((a, b) => a - b));
    expect(fuzzyMatch("krn zz", "KernelCode")).toBeNull();
  });

  it("penalises longer texts for the same match", () => {
    expect(fuzzyMatch("ab", "ab")!.score).toBeGreaterThan(
      fuzzyMatch("ab", "abxxxxxxxx")!.score,
    );
  });
});

describe("scorePath", () => {
  const relative = "src/app/Foo.tsx";
  const name = "Foo.tsx";

  it("returns no positions for a blank query", () => {
    expect(scorePath("  ", relative, name)).toEqual({ score: 0, positions: [] });
  });

  it("adds the filename bonus and offsets positions into the full path", () => {
    const hit = scorePath("foo", relative, name);
    expect(hit).not.toBeNull();
    expect(hit!.positions).toEqual([8, 9, 10]);
    expect(hit!.score).toBe(fuzzyMatch("foo", name)!.score + 400);
  });

  it("falls back to the relative path when the filename does not match", () => {
    const hit = scorePath("src", relative, name);
    expect(hit).toEqual(fuzzyMatch("src", relative));
  });
});
