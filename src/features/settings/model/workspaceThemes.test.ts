// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => path,
  invoke: vi.fn().mockResolvedValue(undefined),
}));
import {
  ACCENT_COLOR_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECTS,
  NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTION,
  NEW_THREAD_BACKGROUND_EFFECT_LABEL,
  THEME_DARK_LIGHTNESS_MAX,
  THEME_HUE_MAX,
  THEME_SATURATION_MAX,
  applyAccentColor,
  applyThemeTint,
  applyWorkspaceTheme,
  chatBackgroundImageRevision,
  initChatBackgroundProfileSchedule,
  loadSidebarTabOrder,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemeSaturation,
  loadWorkspaceTheme,
  newThreadBackgroundEffectDescription,
  newThreadBackgroundEffectLabel,
  saveChangesView,
  saveChatBackgroundScope,
  saveNewThreadBackgroundEffect,
  saveSidebarTabOrder,
  saveThemeDarkLightness,
  saveThemeHue,
  saveThemeSaturation,
  saveWorkspaceTheme,
} from "./appearance";
import { CHAT_BACKGROUND_CONFIG_KEY } from "./chatBackground/config";
import {
  WORKSPACE_THEMES,
  WORKSPACE_THEME_DEFAULT,
  WORKSPACE_THEME_VARIABLE_NAMES,
  workspaceThemeVariables,
} from "./workspaceThemes";

const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  root.className = "";
  root.removeAttribute("style");
});

afterEach(() => {
  localStorage.clear();
  applyWorkspaceTheme(WORKSPACE_THEME_DEFAULT);
});

describe("workspace themes", () => {
  it("gives every theme a unique id and complete hex palettes", () => {
    const ids = WORKSPACE_THEMES.map((theme) => theme.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const theme of WORKSPACE_THEMES) {
      for (const palette of [theme.dark, theme.light]) {
        const { syntax, ...shell } = palette;
        for (const color of [
          ...Object.values(shell),
          ...Object.values(syntax),
        ]) {
          expect(color).toMatch(/^#[0-9a-f]{6}$/);
        }
      }
    }
  });

  it("sets no variables for the default theme", () => {
    expect(workspaceThemeVariables(WORKSPACE_THEME_DEFAULT)).toEqual({});
  });

  it("round-trips the stored theme and falls back on unknown ids", () => {
    expect(loadWorkspaceTheme()).toBe(WORKSPACE_THEME_DEFAULT);
    saveWorkspaceTheme("moss");
    expect(loadWorkspaceTheme()).toBe("moss");
    localStorage.setItem("kernelcode.workspaceTheme", "not-a-theme");
    expect(loadWorkspaceTheme()).toBe(WORKSPACE_THEME_DEFAULT);
  });

  it("applies one theme's variables and clears them on switching back", () => {
    applyWorkspaceTheme("ember");
    expect(root.classList.contains("has-workspace-theme")).toBe(true);
    expect(root.style.getPropertyValue("--wt-dark-surface")).toBe("#120e0c");
    expect(root.style.getPropertyValue("--wt-light-panel-solid")).toBe(
      "#ffffff",
    );
    expect(root.style.getPropertyValue("--wt-dark-syntax-keyword")).toBe(
      "#fe8019",
    );

    applyWorkspaceTheme(WORKSPACE_THEME_DEFAULT);
    expect(root.classList.contains("has-workspace-theme")).toBe(false);
    for (const name of WORKSPACE_THEME_VARIABLE_NAMES) {
      expect(root.style.getPropertyValue(name)).toBe("");
    }
  });
});

const tr = (key: string) => key;

describe("new thread background effect", () => {
  it("has a label and a description for every effect", () => {
    for (const effect of NEW_THREAD_BACKGROUND_EFFECTS) {
      expect(NEW_THREAD_BACKGROUND_EFFECT_LABEL[effect]).toBeTruthy();
      expect(NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTION[effect]).toBeTruthy();
      expect(newThreadBackgroundEffectLabel(effect, tr)).toBe(
        NEW_THREAD_BACKGROUND_EFFECT_LABEL[effect],
      );
      expect(newThreadBackgroundEffectDescription(effect, tr)).toBe(
        NEW_THREAD_BACKGROUND_EFFECT_DESCRIPTION[effect],
      );
    }
    expect(NEW_THREAD_BACKGROUND_EFFECT_DEFAULT).toBe("none");
  });
});

describe("theme values", () => {
  it("clamps saved hue, saturation and lightness", () => {
    saveThemeHue(THEME_HUE_MAX + 20);
    saveThemeSaturation(-5);
    saveThemeDarkLightness(THEME_DARK_LIGHTNESS_MAX + 20);

    expect(loadThemeHue()).toBe(THEME_HUE_MAX);
    expect(loadThemeSaturation()).toBe(0);
    expect(loadThemeDarkLightness()).toBe(THEME_DARK_LIGHTNESS_MAX);
  });

  it("falls back to defaults when nothing was saved", () => {
    expect(loadThemeHue()).toBe(240);
    expect(loadThemeSaturation()).toBe(0);
    expect(loadThemeDarkLightness()).toBe(9);
  });

  it("applies the tint to the document root", () => {
    expect(applyThemeTint(999, 999)).toEqual({
      hue: THEME_HUE_MAX,
      saturation: THEME_SATURATION_MAX,
    });
    expect(root.style.getPropertyValue("--theme-hue")).toBe(
      String(THEME_HUE_MAX),
    );
    expect(root.style.getPropertyValue("--theme-saturation")).toBe(
      `${THEME_SATURATION_MAX}%`,
    );
  });

  it("keeps the saved tint off while the inset layout is active", () => {
    root.classList.add("layout-inset");
    expect(applyThemeTint(10, 20)).toEqual({ hue: 10, saturation: 20 });
    expect(root.style.getPropertyValue("--theme-hue")).toBe("240");
    expect(root.style.getPropertyValue("--theme-saturation")).toBe("0%");
  });
});

describe("saved appearance payloads", () => {
  it("keeps tint variables finite when a value is not a number", () => {
    expect(applyThemeTint(Number.NaN, Number.NaN)).toEqual({
      hue: 0,
      saturation: 0,
    });
    expect(root.style.getPropertyValue("--theme-hue")).toBe("0");
  });

  it("never persists a choice the loader would discard", () => {
    saveNewThreadBackgroundEffect("bogus" as never);
    saveChatBackgroundScope("bogus" as never);
    saveChangesView("bogus" as never);

    const stored = JSON.parse(
      localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? "{}",
    );
    expect(stored.effect).not.toBe("bogus");
    expect(stored.scope).not.toBe("bogus");
    expect(localStorage.getItem("kernelcode.changesView")).not.toBe("bogus");
  });

  it("drops duplicate and unknown sidebar tabs on save", () => {
    saveSidebarTabOrder([
      "sessions",
      "sessions",
      "files",
      "bogus" as never,
    ]);
    expect(loadSidebarTabOrder()).toEqual([
      "sessions",
      "files",
      "inbox",
      "changes",
    ]);
  });

  it("installs the schedule listener only once", () => {
    vi.useFakeTimers();
    try {
      const add = vi.spyOn(window, "addEventListener");
      initChatBackgroundProfileSchedule();
      initChatBackgroundProfileSchedule();
      expect(
        add.mock.calls.filter(
          ([type]) => String(type) === "kernelcode:schemechange",
        ),
      ).toHaveLength(1);
      add.mockRestore();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

describe("accent color", () => {
  it("sets and removes the user accent variables", () => {
    expect(ACCENT_COLOR_DEFAULT).toBeNull();
    expect(applyAccentColor("#4da3f5")).toBe("#4da3f5");
    expect(root.style.getPropertyValue("--user-accent-color")).toBe("#4da3f5");
    expect(root.classList.contains("has-user-accent")).toBe(true);

    expect(applyAccentColor(null)).toBeNull();
    expect(root.style.getPropertyValue("--user-accent-color")).toBe("");
    expect(root.classList.contains("has-user-accent")).toBe(false);
  });
});

describe("background revision", () => {
  it("starts at a timestamp", () => {
    expect(chatBackgroundImageRevision()).toBeGreaterThan(0);
  });
});
