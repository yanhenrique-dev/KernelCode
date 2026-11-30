import { describe, expect, it } from "vitest";
import {
  extractJsonObject,
  limitSection,
  parseJsonObject,
  stringField,
} from "./jsonText";

describe("limitSection", () => {
  it("keeps a value that fits the limit untouched", () => {
    expect(limitSection("abc", 3)).toBe("abc");
    expect(limitSection("abc", 10)).toBe("abc");
  });

  it("cuts the value and marks it truncated", () => {
    expect(limitSection("abcdef", 3)).toBe("abc\n\n[truncated]");
  });
});

describe("extractJsonObject", () => {
  it("returns the first balanced object and ignores the prose around it", () => {
    expect(extractJsonObject('answer: {"a":1} trailing }')).toBe('{"a":1}');
  });

  it("keeps nested objects whole", () => {
    const text = '{"a":{"b":{"c":1}},"d":2}';
    expect(extractJsonObject(text)).toBe(text);
  });

  it("does not count braces inside strings", () => {
    expect(extractJsonObject('{"a":"}"}')).toBe('{"a":"}"}');
  });

  it("does not count an escaped quote as the end of a string", () => {
    expect(extractJsonObject('{"a":"say \\"hi\\""}')).toBe(
      '{"a":"say \\"hi\\""}',
    );
  });

  it("returns null when there is no object or it never closes", () => {
    expect(extractJsonObject("no json here")).toBeNull();
    expect(extractJsonObject('{"a":1')).toBeNull();
  });
});

describe("parseJsonObject", () => {
  it("parses an object mentioned after preamble text", () => {
    expect(parseJsonObject('Sure. {"subject":"Fix the bug"} done')).toEqual({
      subject: "Fix the bug",
    });
  });

  it("skips earlier objects when a later one carries git text fields", () => {
    expect(
      parseJsonObject('{"a":1} noise {"title":"Commit title"}'),
    ).toEqual({ title: "Commit title" });
  });

  it("falls back to the first parsed object when no field is a git text", () => {
    expect(parseJsonObject('preamble {"a":1,"b":2}')).toEqual({ a: 1, b: 2 });
  });

  it("ignores arrays and keeps scanning", () => {
    expect(parseJsonObject('[{"a":1}] and {"message":"hello"}')).toEqual({
      message: "hello",
    });
  });

  it("returns null when nothing parses", () => {
    expect(parseJsonObject("no object")).toBeNull();
    expect(parseJsonObject("{not json}")).toBeNull();
  });
});

describe("stringField", () => {
  it("returns the string field and empties anything else", () => {
    expect(stringField({ subject: "x" }, "subject")).toBe("x");
    expect(stringField({ subject: 1 }, "subject")).toBe("");
    expect(stringField({}, "subject")).toBe("");
  });
});
