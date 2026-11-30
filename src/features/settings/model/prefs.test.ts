// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  loadCollapsedProjectRailMode,
  loadFileTabMode,
  loadModelControls,
  loadSettingsSection,
  saveCollapsedProjectRailMode,
  saveFileTabMode,
  saveModelControls,
  saveSettingsSection,
} from "./prefs";

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("single-choice preference saves", () => {
  it("never persists a settings section the loader would discard", () => {
    saveSettingsSection("bogus" as never);
    expect(loadSettingsSection()).toBe("general");
    expect(localStorage.getItem("kernelcode.settingsSection")).not.toBe("bogus");
  });

  it("never persists a file tab mode the loader would discard", () => {
    saveFileTabMode("bogus" as never);
    expect(loadFileTabMode()).toBe("pane");
    expect(localStorage.getItem("kernelcode.fileTabMode")).not.toBe("bogus");
  });

  it("never persists a collapsed rail mode the loader would discard", () => {
    saveCollapsedProjectRailMode("bogus" as never);
    expect(loadCollapsedProjectRailMode()).toBe("hidden");
    expect(localStorage.getItem("kernelcode.collapsedProjectRailMode")).not.toBe(
      "bogus",
    );
  });

  it("never persists model controls the loader would discard", () => {
    saveModelControls("bogus" as never);
    expect(loadModelControls()).toBe("beside");
    expect(localStorage.getItem("kernelcode.modelControls")).not.toBe("bogus");
  });
});
