import { beforeEach, describe, expect, it } from "vitest";
import {
  clearProjectChatBackgroundSetting,
  loadProjectChatBackground,
  loadProjectChatBackgroundSettings,
  projectChatBackgroundImagePaths,
  projectChatBackgroundImageRevision,
  saveProjectChatBackground,
  saveProjectChatBackgroundSettings,
} from "./projectChatBackground";
import { loadChatBackgroundEmptyOpacity } from "../../settings/model/appearance";

const KEY = "kernelcode:project-chat-backgrounds";

function mockBrowserStorage() {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
      clear: () => data.clear(),
      key: (index: number) => [...data.keys()][index] ?? null,
      get length() {
        return data.size;
      },
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: { dispatchEvent: () => true },
    configurable: true,
  });
}

describe("project chat background settings", () => {
  beforeEach(mockBrowserStorage);

  it("stores independent overrides for each project", () => {
    saveProjectChatBackground("/work/alpha", {
      path: "/backgrounds/alpha.webp",
      opacity: 0.22,
      scope: "empty",
    });
    saveProjectChatBackground("/work/beta", {
      path: "/backgrounds/beta.png",
      opacity: 0.48,
      scope: "all",
    });

    expect(loadProjectChatBackground("/work/alpha")).toEqual({
      path: "/backgrounds/alpha.webp",
      opacity: 0.22,
      scope: "empty",
    });
    expect(loadProjectChatBackground("/work/beta")).toEqual({
      path: "/backgrounds/beta.png",
      opacity: 0.48,
      scope: "all",
    });
  });

  it("clamps visibility to the supported range", () => {
    saveProjectChatBackground("/work/alpha", {
      path: "/backgrounds/alpha.webp",
      opacity: 1,
      scope: "all",
    });
    saveProjectChatBackground("/work/beta", {
      path: "/backgrounds/beta.webp",
      opacity: 0,
      scope: "all",
    });

    expect(loadProjectChatBackground("/work/alpha")?.opacity).toBe(0.65);
    expect(loadProjectChatBackground("/work/beta")?.opacity).toBe(0.05);
  });

  it("falls back safely when stored project data is malformed", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        "/work/alpha": {
          path: "/backgrounds/alpha.webp",
          opacity: "bright",
          scope: "transcript",
        },
      }),
    );

    expect(loadProjectChatBackground("/work/alpha")).toEqual({
      path: "/backgrounds/alpha.webp",
      opacity: loadChatBackgroundEmptyOpacity(),
      scope: "all",
    });
  });

  it("clears one project without changing the others", () => {
    saveProjectChatBackground("/work/alpha", {
      path: "/backgrounds/alpha.webp",
      opacity: 0.2,
      scope: "empty",
    });
    saveProjectChatBackground("/work/beta", {
      path: "/backgrounds/beta.webp",
      opacity: 0.3,
      scope: "all",
    });

    clearProjectChatBackgroundSetting("/work/alpha");

    expect(loadProjectChatBackground("/work/alpha")).toBeNull();
    expect(loadProjectChatBackground("/work/beta")?.path).toBe(
      "/backgrounds/beta.webp",
    );
  });

  it("stores effects independently and preserves older project images", () => {
    localStorage.setItem("kernelcode.newThreadBackgroundEffect", "ascii");
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.webp",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "dither",
    });
    saveProjectChatBackground("/work/beta", {
      path: "/backgrounds/beta.webp",
      opacity: 0.4,
      scope: "empty",
    });

    expect(loadProjectChatBackgroundSettings("/work/alpha")?.effect).toBe(
      "dither",
    );
    expect(loadProjectChatBackgroundSettings("/work/beta")?.effect).toBe(
      "none",
    );

    localStorage.setItem(
      KEY,
      JSON.stringify({
        "/work/alpha": {
          path: "/backgrounds/alpha.webp",
          effect: "unknown",
        },
      }),
    );
    expect(loadProjectChatBackgroundSettings("/work/alpha")?.effect).toBe(
      "none",
    );
  });

  it("inherits layout and adjustments from the global config", () => {
    localStorage.setItem(
      "kernelcode.chatBackgroundConfig",
      JSON.stringify({
        v: 1,
        fit: "contain",
        zoom: 2,
        focal: { x: 0.2, y: 0.8 },
        mirror: true,
        adjust: {
          brightness: 0.8,
          tint: { color: "#123456", amount: 0.3 },
        },
      }),
    );
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.webp",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
    });

    expect(loadProjectChatBackgroundSettings("/work/alpha")).toMatchObject({
      fit: "contain",
      zoom: 2,
      focal: { x: 0.2, y: 0.8 },
      mirror: true,
      adjust: {
        blur: 0,
        brightness: 0.8,
        contrast: 1,
        saturation: 1,
        tint: { color: "#123456", amount: 0.3 },
        vignette: 0,
        grain: 0,
      },
    });
  });

  it("stores explicit layout and adjustments over the inherited fields", () => {
    localStorage.setItem(
      "kernelcode.chatBackgroundConfig",
      JSON.stringify({
        v: 1,
        fit: "contain",
        zoom: 2,
        adjust: { brightness: 0.8, saturation: 0.5 },
      }),
    );
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.webp",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
      fit: "fill",
      zoom: 1.5,
      focal: { x: 0.9, y: 0.1 },
      mirror: false,
      adjust: { contrast: 1.2, grain: 0.4 },
    });

    expect(loadProjectChatBackgroundSettings("/work/alpha")).toMatchObject({
      fit: "fill",
      zoom: 1.5,
      focal: { x: 0.9, y: 0.1 },
      mirror: false,
      adjust: {
        blur: 0,
        brightness: 0.8,
        contrast: 1.2,
        saturation: 0.5,
        vignette: 0,
        grain: 0.4,
      },
    });
  });

  it("stores a color or gradient without an image path", () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      source: { kind: "color", value: "#123456" },
      path: "",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
    });
    saveProjectChatBackgroundSettings("/work/beta", {
      source: {
        kind: "gradient",
        type: "radial",
        angle: 0,
        stops: [
          { at: 0, color: "#000000" },
          { at: 1, color: "#ffffff" },
        ],
      },
      path: "",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
    });

    expect(loadProjectChatBackgroundSettings("/work/alpha")).toMatchObject({
      source: { kind: "color", value: "#123456" },
      path: "",
    });
    expect(loadProjectChatBackgroundSettings("/work/beta")?.source).toEqual({
      kind: "gradient",
      type: "radial",
      angle: 0,
      stops: [
        { at: 0, color: "#000000" },
        { at: 1, color: "#ffffff" },
      ],
    });
    // The image-only readers keep treating these projects as having no image.
    expect(loadProjectChatBackground("/work/alpha")).toBeNull();
    expect(projectChatBackgroundImagePaths()).toEqual([]);
  });

  it("does not reprocess the image for effect and visibility updates", () => {
    const imageRevision = projectChatBackgroundImageRevision();
    const settings = {
      path: "/backgrounds/alpha.webp",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all" as const,
      effect: "none" as const,
    };
    saveProjectChatBackgroundSettings("/work/alpha", settings, true);
    expect(projectChatBackgroundImageRevision()).toBe(imageRevision + 1);

    saveProjectChatBackgroundSettings("/work/alpha", {
      ...settings,
      emptyOpacity: 0.4,
      effect: "dither",
    });
    expect(projectChatBackgroundImageRevision()).toBe(imageRevision + 1);
  });
});
