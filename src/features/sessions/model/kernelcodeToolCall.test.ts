import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { kernelcodeToolCall, kernelcodeWorkSummary } from "./kernelcodeToolCall";

function shell(text: string): Block {
  return { id: text, role: "tool", text, tool: { kind: "shell" } };
}

describe("KernelCode CLI tool calls", () => {
  it("recognizes app actions with absolute, quoted, or bare executables", () => {
    expect(
      kernelcodeToolCall(
        shell(
          "/repo/target/debug/KernelCode.app/Contents/MacOS/kernelcode app notes.list --json '{}'",
        ),
      )?.label,
    ).toBe("List notes");
    expect(
      kernelcodeToolCall(
        shell(
          "'/Applications/KernelCode App/kernelcode' app folders.move --input -",
        ),
      )?.label,
    ).toBe("Move a session");
    expect(
      kernelcodeToolCall(
        shell('"C:\\Program Files\\KernelCode\\kernelcode.exe" app notes.list'),
      )?.label,
    ).toBe("List notes");
    expect(kernelcodeToolCall(shell("kernelcode app --help"))?.label).toBe(
      "View CLI commands",
    );
    expect(
      kernelcodeToolCall(shell("kernelcode app sessions.read --json '{}'"))?.label,
    ).toBe("Read a session");
    expect(
      kernelcodeToolCall(shell("kernelcode app sessions.send --json '{}'"))?.label,
    ).toBe("Continue a session");
    expect(
      kernelcodeToolCall(shell("kernelcode app sessions.draft --json '{}'"))?.label,
    ).toBe("Save a draft");
    for (const [action, label] of [
      ["sessions.stop", "Stop a session"],
      ["sessions.archive", "Archive a session"],
      ["sessions.delete", "Delete a session"],
    ]) {
      expect(
        kernelcodeToolCall(shell(`kernelcode app ${action} --json '{}'`))?.label,
      ).toBe(label);
    }
    expect(
      kernelcodeToolCall(shell("kernelcode app notes.write --input -"))?.label,
    ).toBe("Write a note");
    expect(
      kernelcodeToolCall({
        id: "generic",
        role: "tool",
        text: "Run command:",
        tool: { kind: "other", title: "kernelcode app sessions.start" },
      })?.label,
    ).toBe("Start a session");
    expect(
      kernelcodeToolCall({
        id: "codex-action",
        role: "tool",
        text: "List",
        tool: {
          kind: "execute",
          preview: { kind: "shell", title: "kernelcode app notes.list" },
        },
      })?.label,
    ).toBe("List notes");
  });

  it("does not restyle unrelated commands or text mentioning the CLI", () => {
    expect(
      kernelcodeToolCall(shell("echo kernelcode app notes.list")),
    ).toBeUndefined();
    expect(kernelcodeToolCall(shell("kernelcode control list"))).toBeUndefined();
    expect(
      kernelcodeToolCall({
        id: "prose",
        role: "assistant",
        text: "kernelcode app notes.list",
      }),
    ).toBeUndefined();
  });

  it("does not compact compound shell commands or hide a longer shell preview", () => {
    for (const command of [
      "kernelcode app notes.list && echo extra",
      "kernelcode app notes.list; echo extra",
      "kernelcode app notes.list | cat",
      "kernelcode app notes.list\necho extra",
      "kernelcode app notes.list --json \"$(echo extra)\"",
    ]) {
      expect(kernelcodeToolCall(shell(command))).toBeUndefined();
    }
    expect(
      kernelcodeToolCall({
        id: "short-title",
        role: "tool",
        text: "kernelcode app notes.list",
        tool: {
          kind: "shell",
          title: "kernelcode app notes.list",
          preview: {
            kind: "shell",
            title: "kernelcode app notes.list && echo extra",
          },
        },
      }),
    ).toBeUndefined();
    expect(
      kernelcodeToolCall(
        shell("kernelcode app sessions.send --json '{\"prompt\":\"a; b\"}'"),
      )?.command,
    ).toBe("kernelcode app sessions.send --json '{\"prompt\":\"a; b\"}'");
  });

  it("names a group only when all its tool calls use KernelCode", () => {
    const calls = [
      shell("kernelcode app --help"),
      shell("kernelcode app notes.list"),
    ];
    expect(kernelcodeWorkSummary(calls, true)).toBe("Using KernelCode");
    expect(kernelcodeWorkSummary(calls, false)).toBe("Used KernelCode");
    expect(
      kernelcodeWorkSummary([...calls, shell("git status")], true),
    ).toBeUndefined();
  });
});
