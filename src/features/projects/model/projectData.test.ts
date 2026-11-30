import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearProjectLogo } from "./projectLogos";
import { clearProjectChatBackground } from "./chatBackground";
import {
  deleteSession,
  listSessionsByProject,
  type SessionSummary,
} from "../../sessions/data/sessionStore";
import { DEFAULT_RUNTIME_MODE } from "../../sessions/model/session";
import { removeProjectData } from "./projectData";
import { projectKey } from "../../../shared/lib/paths";
import {
  loadSessionFolders,
  saveSessionFolders,
} from "../../sessions/model/sessionFolders";
import {
  loadTabGroupLabels,
  saveTabGroupLabel,
} from "../../workspace/model/tabGroups";
import {
  loadProjectChatBackgroundSettings,
  saveProjectChatBackgroundSettings,
} from "./projectChatBackground";
import { rebaseProjectData } from "./projectData";
import {
  loadProjectSidebarTab,
  saveProjectSidebarTab,
} from "../../settings/model/projectSidebarTab";
import {
  loadProjectGroupAssignments,
  saveProjectGroups,
  setProjectGroupAssignment,
} from "./projectGroups";

function mockBrowserStorage() {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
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
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: new EventTarget(),
  });
}

vi.mock("./projectLogos", () => ({
  clearProjectLogo: vi.fn(),
}));
vi.mock("./chatBackground", () => ({
  clearProjectChatBackground: vi.fn(),
}));
vi.mock("../../sessions/data/sessionStore", () => ({
  listSessionsByProject: vi.fn(),
  deleteSession: vi.fn(),
}));

beforeEach(mockBrowserStorage);

describe("rebaseProjectData", () => {
  it("moves path-keyed project settings to the renamed folder", () => {
    const from = "/work/kernelcode";
    const to = "/work/kernelcode-personal";
    const oldKey = projectKey(from);
    const newKey = projectKey(to);

    saveProjectGroups([{ id: "personal", name: "Personal", collapsed: false }]);
    setProjectGroupAssignment(from, "personal");
    saveTabGroupLabel(oldKey, "My KernelCode");
    saveProjectSidebarTab(from, "changes");
    saveProjectChatBackgroundSettings(oldKey, {
      path: "/images/background.png",
      emptyOpacity: 0.2,
      sessionOpacity: 0.1,
      scope: "all",
      effect: "dither",
    });
    saveSessionFolders(from, [
      {
        id: "folder-1",
        name: "Active",
        sessionIds: ["session-1"],
        collapsed: false,
      },
    ]);

    rebaseProjectData(from, to);

    expect(loadTabGroupLabels()).toEqual({ [newKey]: "My KernelCode" });
    expect(loadProjectGroupAssignments()).toEqual({ [to]: "personal" });
    expect(loadProjectChatBackgroundSettings(oldKey)).toBeNull();
    expect(loadProjectChatBackgroundSettings(newKey)?.path).toBe(
      "/images/background.png",
    );
    expect(loadProjectChatBackgroundSettings(newKey)?.effect).toBe("dither");
    expect(loadSessionFolders(from)).toEqual([]);
    expect(loadSessionFolders(to)[0]?.name).toBe("Active");
    expect(loadProjectSidebarTab(to)).toBe("changes");
    expect(loadProjectSidebarTab(from)).toBe("sessions");
  });
});

describe("removeProjectData", () => {
  const sessions: SessionSummary[] = ["chat-1", "chat-2"].map((id) => ({
    id,
    cwd: "/work/repo",
    harness: "opencode",
    model: "",
    runtimeMode: DEFAULT_RUNTIME_MODE,
    title: "",
    createdAt: 0,
    updatedAt: 0,
  }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listSessionsByProject).mockResolvedValue(sessions);
    vi.mocked(deleteSession).mockResolvedValue(undefined);
    vi.mocked(clearProjectLogo).mockResolvedValue(undefined);
  });

  it("reports a failed chat delete and keeps the appearance pointer", async () => {
    vi.mocked(deleteSession).mockRejectedValue(new Error("database is locked"));

    await expect(removeProjectData("/work/repo")).resolves.toContain("chats");
    expect(clearProjectLogo).not.toHaveBeenCalled();
    expect(clearProjectChatBackground).not.toHaveBeenCalled();
  });

  it("reports a failed logo delete after the chats are gone", async () => {
    vi.mocked(clearProjectLogo).mockRejectedValue(new Error("file busy"));

    await expect(removeProjectData("/work/repo")).resolves.toEqual(["logo"]);
    expect(deleteSession).toHaveBeenCalledTimes(2);
    expect(clearProjectChatBackground).toHaveBeenCalledTimes(1);
  });

  it("clears everything and reports nothing when every step works", async () => {
    await expect(removeProjectData("/work/repo")).resolves.toEqual([]);
    expect(clearProjectLogo).toHaveBeenCalledTimes(1);
    expect(clearProjectChatBackground).toHaveBeenCalledTimes(1);
  });
});
