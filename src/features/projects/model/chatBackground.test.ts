import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearProjectChatBackground,
  collectOrphanChatBackgrounds,
  pickAndSaveChatBackground,
  pickAndSaveProjectChatBackground,
  projectChatBackgroundSrc,
  removeChatBackground,
} from "./chatBackground";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  open: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => `asset://${path}`,
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: mocks.open }));

const projectKey = "kernelcode:project-chat-backgrounds";
const globalKey = "kernelcode.chatBackgroundConfig";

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
}

describe("chat background image", () => {
  beforeEach(() => {
    mocks.invoke.mockReset();
    mocks.open.mockReset();
    mockBrowserStorage();
  });

  it("saves a picked image through the Rust host with its path", async () => {
    mocks.open.mockResolvedValue("/Pictures/aurora.webp");
    mocks.invoke.mockResolvedValue(
      "/app-data/backgrounds/chat-background.webp",
    );

    await expect(pickAndSaveChatBackground()).resolves.toBe(
      "/app-data/backgrounds/chat-background.webp",
    );
    expect(mocks.invoke).toHaveBeenCalledWith("save_chat_background", {
      sourcePath: "/Pictures/aurora.webp",
    });
    expect(
      mocks.invoke.mock.calls.some(([command]) => command === "read_binary_file"),
    ).toBe(false);
  });

  it("leaves the current background alone when picking is cancelled", async () => {
    mocks.open.mockResolvedValue(null);
    await expect(pickAndSaveChatBackground()).resolves.toBeNull();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("removes the saved background", async () => {
    mocks.invoke.mockResolvedValue(undefined);
    await removeChatBackground();
    expect(mocks.invoke).toHaveBeenCalledWith("remove_chat_background");
  });

  it("saves a project image through the Rust host with project and path", async () => {
    mocks.open.mockResolvedValue("/Pictures/grid.png");
    mocks.invoke.mockResolvedValue("/app-data/backgrounds/project-abc.png");

    await expect(
      pickAndSaveProjectChatBackground("/work/agent-terminal"),
    ).resolves.toBe("/app-data/backgrounds/project-abc.png");
    expect(mocks.invoke).toHaveBeenCalledWith("save_project_chat_background", {
      project: "/work/agent-terminal",
      sourcePath: "/Pictures/grid.png",
    });
    expect(
      mocks.invoke.mock.calls.some(([command]) => command === "read_binary_file"),
    ).toBe(false);
  });

  it("removes only the selected project's saved background", async () => {
    mocks.invoke.mockResolvedValue(undefined);

    await clearProjectChatBackground("/work/agent-terminal");

    expect(mocks.invoke).toHaveBeenCalledWith(
      "remove_project_chat_background",
      { project: "/work/agent-terminal" },
    );
  });

  it("cache-busts project background URLs after replacement", () => {
    expect(projectChatBackgroundSrc("/app-data/background.png", 42)).toBe(
      "asset:///app-data/background.png?v=42",
    );
  });

  it("collects only backgrounds no setting references", async () => {
    localStorage.setItem(
      projectKey,
      JSON.stringify({
        "/work/agent-terminal": {
          config: {
            v: 1,
            source: { kind: "image", path: "/app-data/backgrounds/project.png" },
          },
        },
      }),
    );
    localStorage.setItem(
      globalKey,
      JSON.stringify({
        v: 1,
        source: { kind: "image", path: "/app-data/backgrounds/global.png" },
      }),
    );
    mocks.invoke.mockResolvedValue(1);

    await expect(collectOrphanChatBackgrounds()).resolves.toBe(1);
    expect(mocks.invoke).toHaveBeenCalledWith("collect_chat_backgrounds", {
      referenced: [
        "/app-data/backgrounds/project.png",
        "/app-data/backgrounds/global.png",
      ],
    });
  });
});
