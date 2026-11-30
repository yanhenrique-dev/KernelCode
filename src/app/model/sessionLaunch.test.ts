// @vitest-environment happy-dom
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { rememberProject } from "../../features/projects/model/recents";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import {
  newSession,
  type Attachment,
  type Session,
} from "../../features/sessions/model/session";
import {
  leafIds,
  newTab,
  splitPane,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { filterTabsForProject } from "../../features/workspace/model/workspaceTabGroups";
import { acceptSessionLaunch } from "./sessionLaunch";
import type { SubmissionAcceptance } from "./submissionAcceptance";

const storedValues = new Map<string, string>();
vi.stubGlobal("localStorage", {
  clear: () => storedValues.clear(),
  getItem: (key: string) => storedValues.get(key) ?? null,
  setItem: (key: string, value: string) => storedValues.set(key, value),
  removeItem: (key: string) => storedValues.delete(key),
});

beforeEach(() => {
  localStorage.clear();
});

function setup(reveal = false) {
  const oldSession = newSession("opencode", "/old-project");
  const oldTab = newTab(oldSession.id);
  const state = {
    sessions: [oldSession],
    tabs: [oldTab],
    projectCwd: oldSession.cwd,
    recents: rememberProject(oldSession.cwd),
    activeTabId: oldTab.id,
  };
  const request: SessionLaunch = {
    cwd: "/new-project",
    harness: "opencode",
    prompt: "hello from the operator",
    reveal,
  };
  const commit = vi.fn(
    (id: string, text: string, _attachments: Attachment[]) => {
      state.sessions = state.sessions.map((session) =>
        session.id === id
          ? {
              ...session,
              blocks: [
                ...session.blocks,
                { id: "user-turn", role: "user" as const, text },
              ],
            }
          : session,
      );
      return true;
    },
  );
  const submit = vi.fn(
    (...args: Parameters<typeof commit>): SubmissionAcceptance =>
      commit(...args),
  );
  const workspace = {
    getSessions: () => state.sessions,
    updateSessions: (update: (sessions: Session[]) => Session[]) => {
      state.sessions = update(state.sessions);
    },
    appendTab: vi.fn((tab: WorkspaceTab) => {
      state.tabs.push(tab);
    }),
    setProjectCwd: vi.fn((cwd: string) => {
      state.projectCwd = cwd;
    }),
    setRecents: vi.fn((recents: typeof state.recents) => {
      state.recents = recents;
    }),
    revealTab: vi.fn((id: string, cwd: string) => {
      // Assert the title bar and recents already point at the revealed project.
      expect(
        filterTabsForProject(state.tabs, state.sessions, state.projectCwd).some(
          (tab) => tab.id === id,
        ),
      ).toBe(true);
      expect(state.recents[0].path).toBe(request.cwd);
      expect(cwd).toBe(request.cwd);
      state.activeTabId = id;
    }),
    submit,
    saveDraft: vi.fn(
      (
        id: string,
        text: string,
        _attachments: Attachment[],
        requestId: string,
      ) => {
        state.sessions = state.sessions.map((session) =>
          session.id === id
            ? {
                ...session,
                blocks: [
                  ...session.blocks,
                  {
                    id: "draft-turn",
                    role: "user" as const,
                    text,
                    draft: true,
                    appRequestId: requestId,
                  },
                ],
              }
            : session,
        );
        return true;
      },
    ),
  };
  return { state, oldTab, request, commit, workspace };
}

it("switches project and recents before revealing a cross-project session", async () => {
  const { state, workspace, request } = setup(true);
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(state.projectCwd).toBe("/new-project");
  expect(state.recents.map((entry) => entry.path)).toEqual([
    "/new-project",
    "/old-project",
  ]);
  expect(workspace.revealTab).toHaveBeenCalledOnce();
  expect(
    filterTabsForProject(state.tabs, state.sessions, state.projectCwd).map(
      (tab) => tab.id,
    ),
  ).toContain(state.activeTabId);
});

it("leaves the selected project, recents, and active tab unchanged for background launches", async () => {
  const { state, oldTab, workspace, request } = setup();
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(state.projectCwd).toBe("/old-project");
  expect(state.activeTabId).toBe(oldTab.id);
  expect(state.recents.map((entry) => entry.path)).toEqual(["/old-project"]);
  expect(workspace.setProjectCwd).not.toHaveBeenCalled();
  expect(workspace.setRecents).not.toHaveBeenCalled();
  expect(workspace.revealTab).not.toHaveBeenCalled();
});

it("starts a session without a workspace tab when asked, even if revealed", async () => {
  const { state, oldTab, request, commit, workspace } = setup(true);
  await acceptSessionLaunch(request, "mono-launch", workspace, undefined, false);
  expect(state.sessions.map((session) => session.id)).toContain("mono-launch");
  expect(commit).toHaveBeenCalledOnce();
  expect(workspace.appendTab).not.toHaveBeenCalled();
  expect(state.tabs).toEqual([oldTab]);
  expect(workspace.revealTab).not.toHaveBeenCalled();
  expect(workspace.setProjectCwd).not.toHaveBeenCalled();
});

it("starts the first turn in the requested mode", async () => {
  const { request, workspace } = setup();
  request.intent = "orchestrate";
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(workspace.submit).toHaveBeenCalledWith(
    "app-session",
    request.prompt,
    [],
    { intent: "orchestrate" },
  );
});

it.each([false, true])(
  "keeps a hidden launch hidden before submission (draft: %s)",
  async (draft) => {
    const { state, request, workspace } = setup();
    request.sidebarHidden = true;
    request.draft = draft;
    const save = (draft ? workspace.saveDraft : workspace.submit) as unknown as Mock<
      (id: string, text: string, attachments: Attachment[], requestId?: string) => unknown
    >;
    const original = save.getMockImplementation()!;
    save.mockImplementation((...args) => {
      expect(
        state.sessions.find((session) => session.id === args[0])?.sidebarHidden,
      ).toBe(true);
      return original(...args);
    });
    await acceptSessionLaunch(request, "app-session", workspace);
    expect(
      state.sessions.find((session) => session.id === "app-session"),
    ).toMatchObject({ sidebarHidden: true, quickLaunchAccepted: true });
    request.sidebarHidden = false;
    await acceptSessionLaunch(request, "app-session", workspace);
    expect(
      state.sessions.find((session) => session.id === "app-session")
        ?.sidebarHidden,
    ).toBe(true);
    expect(save).toHaveBeenCalledOnce();
  },
);

it("creates a draft-only session without submitting an agent turn", async () => {
  const { state, request, workspace } = setup();
  request.draft = true;
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(workspace.submit).not.toHaveBeenCalled();
  expect(workspace.saveDraft).toHaveBeenCalledWith(
    "app-session",
    request.prompt,
    [],
    "app-session",
  );
  expect(
    state.sessions.find((session) => session.id === "app-session"),
  ).toMatchObject({
    quickLaunchAccepted: true,
    blocks: [
      {
        role: "user",
        text: request.prompt,
        draft: true,
        appRequestId: "app-session",
      },
    ],
  });
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(workspace.saveDraft).toHaveBeenCalledOnce();
  state.sessions = state.sessions.map((session) =>
    session.id === "app-session"
      ? {
          ...session,
          quickLaunchAccepted: undefined,
          blocks: session.blocks.map((block) => ({ ...block, draft: false })),
        }
      : session,
  );
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(workspace.saveDraft).toHaveBeenCalledOnce();
});

it("places successive sessions in right and down splits of the same tab", async () => {
  const { state, oldTab, request, workspace } = setup(true);
  request.cwd = state.sessions[0].cwd;
  request.draft = true;
  const placeSession = vi.fn(
    (
      sessionId: string,
      placement: { direction: "right" | "down"; besideSessionId: string },
    ) => {
      const tab = state.tabs.find((entry) =>
        leafIds(entry.layout).includes(placement.besideSessionId),
      );
      if (!tab) throw new Error("Target pane unavailable");
      state.tabs = state.tabs.map((entry) =>
        entry.id === tab.id
          ? {
              ...entry,
              layout: splitPane(
                entry.layout,
                placement.besideSessionId,
                placement.direction,
                sessionId,
              ),
              focusedId: sessionId,
            }
          : entry,
      );
      return tab.id;
    },
  );
  await acceptSessionLaunch(
    request,
    "right-session",
    { ...workspace, placeSession },
    { direction: "right", besideSessionId: state.sessions[0].id },
  );
  await acceptSessionLaunch(
    request,
    "down-session",
    { ...workspace, placeSession },
    { direction: "down", besideSessionId: "right-session" },
  );
  expect(state.tabs).toHaveLength(1);
  expect(state.tabs[0].id).toBe(oldTab.id);
  expect(state.tabs[0].layout).toMatchObject({
    type: "split",
    dir: "right",
    children: [
      { type: "leaf", id: state.sessions[0].id },
      {
        type: "split",
        dir: "down",
        children: [
          { type: "leaf", id: "right-session" },
          { type: "leaf", id: "down-session" },
        ],
      },
    ],
  });
  expect(workspace.appendTab).not.toHaveBeenCalled();
  expect(workspace.revealTab).toHaveBeenLastCalledWith(oldTab.id, request.cwd);
  expect(workspace.submit).not.toHaveBeenCalled();
});

it("rejects a missing pane before adding or submitting a session", async () => {
  const { state, request, workspace } = setup();
  await expect(
    acceptSessionLaunch(
      request,
      "lost-session",
      {
        ...workspace,
        placeSession: () => {
          throw new Error("Target pane unavailable");
        },
      },
      { direction: "right", besideSessionId: "missing" },
    ),
  ).rejects.toThrow("Target pane unavailable");
  expect(state.sessions.some((session) => session.id === "lost-session")).toBe(
    false,
  );
  expect(workspace.submit).not.toHaveBeenCalled();
});

it("does not submit an accepted prompt again", async () => {
  const { workspace, request } = setup();
  await acceptSessionLaunch(request, "app-session", workspace);
  await acceptSessionLaunch(request, "app-session", workspace);
  expect(workspace.submit).toHaveBeenCalledOnce();
});
