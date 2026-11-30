import { describe, expect, it } from "vitest";
import { stripAnsi } from "./ansi";

describe("stripAnsi", () => {
  it("removes SGR colour codes from captured output", () => {
    expect(stripAnsi("\u001b[2m\u001b[33mwarning\u001b[39m\u001b[22m")).toBe(
      "warning",
    );
  });

  it("removes OSC titles terminated by BEL or ST", () => {
    expect(stripAnsi("\u001b]0;build title\u0007done")).toBe("done");
    expect(stripAnsi("\u001b]8;;https://example.com\u001b\\link")).toBe(
      "link",
    );
  });

  it("keeps plain text, newlines and tabs untouched", () => {
    const text = "line one\n\tline two";
    expect(stripAnsi(text)).toBe(text);
  });

  it("removes colon-parameter colours and private-mode sequences", () => {
    expect(stripAnsi("\u001b[38:2:255:0:0mred\u001b[0m")).toBe("red");
    expect(stripAnsi("\u001b[?25lhidden\u001b[?25h")).toBe("hidden");
  });

  it("strips the 8-bit C1 equivalents of CSI and OSC", () => {
    expect(stripAnsi("\u009b31mred\u009b0m")).toBe("red");
    expect(stripAnsi("\u009d0;build title\u0007done")).toBe("done");
    expect(stripAnsi("\u009d8;;https://example.com\u009clink")).toBe("link");
  });

  it("does not eat a bare bracket sequence", () => {
    expect(stripAnsi("[2m wallpaper")).toBe("[2m wallpaper");
  });
});
