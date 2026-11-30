import { describe, expect, it } from "vitest";

import { titleBarTrailingActions } from "./titleBarActions";

function actions(overrides: Partial<Parameters<typeof titleBarTrailingActions>[0]> = {}) {
  return titleBarTrailingActions({
    inset: false,
    mono: false,
    projectless: false,
    railClosed: false,
    sessionSidebarOpen: true,
    ...overrides,
  });
}

describe("titleBarTrailingActions", () => {
  it("keeps new session in the title bar while the rail is open", () => {
    expect(actions()).toEqual({
      showGoToFile: false,
      showNewSession: true,
    });
  });

  it("does not repeat the sidebar picker's actions when the rail closes", () => {
    expect(actions({ railClosed: true })).toEqual({
      showGoToFile: false,
      showNewSession: false,
    });
  });

  it("carries both actions when the rail and the sidebar are closed", () => {
    expect(
      actions({ railClosed: true, sessionSidebarOpen: false }),
    ).toEqual({
      showGoToFile: true,
      showNewSession: true,
    });
  });

  it("hides new session in the inset layout, where the tab strip has one", () => {
    expect(actions({ inset: true })).toEqual({
      showGoToFile: false,
      showNewSession: false,
    });
    expect(actions({ inset: true, sessionSidebarOpen: false })).toEqual({
      showGoToFile: true,
      showNewSession: false,
    });
  });

  it("keeps the actions out of a Mono's title bar", () => {
    expect(actions({ mono: true })).toMatchObject({ showNewSession: false });
  });

  it("keeps the actions out of a projectless window", () => {
    expect(actions({ projectless: true })).toEqual({
      showGoToFile: false,
      showNewSession: false,
    });
  });
});
