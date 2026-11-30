import { describe, expect, it } from "vitest";
import { composerDocks, type ComposerDockInput } from "./composerDock";

const base: ComposerDockInput = {
  remoteSessionLoading: false,
  draftBlock: false,
  isEmpty: false,
  inboxAsk: false,
  agent: false,
};

describe("composerDocks", () => {
  it("docks a session that already has a transcript", () => {
    expect(composerDocks(base)).toBe(true);
  });

  it("keeps an empty session centered, even when a side pane opens", () => {
    // A split is deliberately not an input: an empty session keeps its
    // invitation centered instead of jumping to the bottom.
    expect(composerDocks({ ...base, isEmpty: true })).toBe(false);
  });

  it("docks an empty session while a remote one is still loading", () => {
    expect(
      composerDocks({ ...base, isEmpty: true, remoteSessionLoading: true }),
    ).toBe(true);
  });

  it("keeps a draft above the transcript instead of docking it", () => {
    expect(composerDocks({ ...base, draftBlock: true })).toBe(false);
  });

  it("docks an inbox question and a Mono agent", () => {
    expect(composerDocks({ ...base, isEmpty: true, inboxAsk: true })).toBe(
      true,
    );
    expect(composerDocks({ ...base, isEmpty: true, agent: true })).toBe(true);
  });
});
