import { describe, expect, it } from "vitest";
import { formatText } from "./format";

describe("formatText", () => {
  it("formats a supported file with the parser for its extension", async () => {
    const result = await formatText("src/example.ts", "const  x=1", 0);
    expect(result?.formatted).toBe("const x = 1;\n");
  });

  it("formats JSON without a file-specific parser", async () => {
    const result = await formatText("package.json", '{"a":1}', 0);
    expect(result?.formatted).toBe('{ "a": 1 }\n');
  });

  it("returns null for an extension it does not format", async () => {
    expect(await formatText("notes.txt", "hello", 0)).toBeNull();
    expect(await formatText("script.py", "print(1)", 0)).toBeNull();
  });

  it("returns null instead of formatting an oversized file", async () => {
    const source = `// ${"x".repeat(512 * 1024)}`;
    expect(await formatText("src/big.ts", source, 0)).toBeNull();
  });

  it("returns null when the source does not parse", async () => {
    expect(await formatText("src/broken.ts", "const = ;", 0)).toBeNull();
  });
});
