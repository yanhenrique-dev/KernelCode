// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ discord: false, background: false }));
vi.mock("./discordPresence", () => ({
  discordPresenceEnabled: { load: () => state.discord },
}));
vi.mock("./chatBackground/legacy", () => ({
  loadGlobalChatBackground: () => ({
    config: {
      source: state.background ? { kind: "image", path: "/tmp/a.png" } : undefined,
    },
  }),
}));

import { searchSettings } from "./catalog";

const ids = (query: string) =>
  searchSettings(query, 20, { inset: false }).map((result) => result.settingId);

describe("settings search", () => {
  it("indexes rows that exist on the General and Chat pages", () => {
    expect(ids("start with the system")).toContain("autostart");
    expect(ids("start minimized")).toContain("autostart-minimized");
    expect(ids("message outline")).toContain("message-outline");
    expect(ids("line counts")).toContain("edit-line-counts");
  });


  it("finds common rows with Portuguese keywords", () => {
    expect(ids("notificacao")).toContain("notifications");
    expect(ids("papel fundo")).toContain("chat-background");
  });
  it("ignores invalid result limits", () => {
    expect(searchSettings("discord", Number.NaN)).toEqual(
      searchSettings("discord"),
    );
    expect(searchSettings("discord", -3)).toEqual([]);
  });

  it("offers Discord sub-rows only while Discord presence is on", () => {
    state.discord = false;
    expect(ids("discord")).not.toContain("discord-presence-project");
    state.discord = true;
    expect(ids("discord")).toContain("discord-presence-project");
  });

  it("offers chat-background panels only while a source is set", () => {
    state.background = false;
    expect(ids("chat background")).not.toContain(
      "chat-background-panel-effects",
    );
    state.background = true;
    expect(ids("chat background")).toContain(
      "chat-background-panel-effects",
    );
  });
});
