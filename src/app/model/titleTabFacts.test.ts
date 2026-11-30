import { describe, expect, it, vi } from "vitest";

// The tab label helper reads the locale through localeNow; pin it to a
// non-English fallback so the default-title comparison is locale-independent.
const trNow = vi.hoisted(() =>
  vi.fn((key: string) =>
    key === "shell.title.new_session" ? "Nova sessão" : key,
  ),
);
vi.mock("./localeNow", () => ({ trNow }));

import {
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import { newTab } from "../../features/workspace/model/layout";
import {
  conversationTitle,
  isBlankWorkspaceTab,
  lastUserBlockId,
  toTitleTab,
} from "./titleTabFacts";

function session(id: string, overrides: Partial<Session> = {}): Session {
  return {
    ...newSession("opencode", "/repo"),
    id,
    providerAccountId: "default",
    ...overrides,
  };
}

describe("titleTabFacts", () => {
  it("finds the last user block", () => {
    const value = session("s1", {
      blocks: [
        { id: "u1", role: "user", text: "one" },
        { id: "a1", role: "assistant", text: "two" },
        { id: "u2", role: "user", text: "three" },
      ],
    });
    expect(lastUserBlockId(value)).toBe("u2");
    expect(lastUserBlockId(session("s2"))).toBeUndefined();
  });

  it("treats the default title as empty in the active locale", () => {
    expect(trNow("shell.title.new_session")).toBe("Nova sessão");
    expect(conversationTitle(session("s1"))).toBe("");
    expect(conversationTitle(session("s2", { title: "Real title" }))).toBe(
      "Real title",
    );
  });

  it("projects the focused session into a title tab", () => {
    const value = session("s1", { title: "Focused" });
    const tab = newTab(value.id);
    expect(isBlankWorkspaceTab(tab, [value])).toBe(true);
    expect(toTitleTab(tab, [value], new Set(), new Set())).toMatchObject({
      id: tab.id,
      project: "repo",
      title: "Focused",
      sessionCount: 1,
      harnesses: ["opencode"],
      busyHarnesses: [],
      doneHarnesses: [],
      blank: true,
    });
  });

  it("marks busy and unseen-finished harnesses", () => {
    const value = session("s1", { busy: true, title: "Working" });
    const tab = newTab(value.id);
    const projected = toTitleTab(
      tab,
      [value],
      new Set(),
      new Set([value.id]),
    );
    expect(projected.busyHarnesses).toEqual(["opencode"]);
    expect(projected.doneHarnesses).toEqual(["opencode"]);
    expect(projected.blank).toBe(false);
  });
});
