// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearComposerDraft,
  getComposerDraft,
  getComposerDraftAttachments,
} from "../model/draftCache";
import type { LinkedWorkItemUpdateCard } from "../../inbox/model/linkedWorkItemActivity";
import type { Block, Session } from "../model/session";
import { SessionBody } from "./SessionBody";
import type { SessionBodyProps } from "./sessionBodyProps";

const mocks = vi.hoisted(() => ({
  composer: null as Record<string, any> | null,
  agentTranscript: null as Record<string, any> | null,
  taskCardOutside: false,
}));

vi.mock("./Composer", async () => {
  const { createElement } = await import("react");
  return {
    Composer: (props: Record<string, any>) => {
      mocks.composer = props;
      return createElement("div", { "data-testid": "composer" });
    },
  };
});

vi.mock("./AgentTranscript", async () => {
  const { createElement } = await import("react");
  return {
    AgentTranscript: (props: Record<string, any>) => {
      mocks.agentTranscript = props;
      return createElement("div", {
        "data-testid": "agent-transcript",
        "data-task-block": props.latestTaskBlockId,
      });
    },
  };
});

vi.mock("./BtwSheet", async () => {
  const { createElement } = await import("react");
  return {
    BtwSheet: (props: { cwd: string }) =>
      createElement("div", {
        "data-testid": "btw-sheet",
        "data-cwd": props.cwd,
      }),
  };
});

vi.mock("./EmptySession", async () => {
  const { createElement } = await import("react");
  return {
    EmptySession: (props: { composer?: unknown }) =>
      createElement("div", { "data-testid": "empty" }, props.composer as never),
  };
});

vi.mock("./ProviderConnectionBanner", async () => {
  const { createElement } = await import("react");
  return {
    ProviderConnectionBanner: () =>
      createElement("div", { "data-testid": "provider-banner" }),
  };
});

vi.mock("./ComposerTaskDock", async () => {
  const { createElement } = await import("react");
  return {
    ComposerTaskDock: (props: { items: unknown[] }) =>
      createElement("div", {
        "data-testid": "task-dock",
        "data-items": String(props.items.length),
      }),
  };
});

vi.mock("../../inbox/ui/LinkedWorkItemUpdateNotice", async () => {
  const { createElement } = await import("react");
  return {
    LinkedWorkItemUpdateNotice: () =>
      createElement("div", { "data-testid": "update-notice" }),
  };
});

vi.mock("../../monos/ui/MonoHeader", async () => {
  const { createElement } = await import("react");
  return {
    MonoHeader: (props: { greeting?: boolean }) =>
      createElement("div", {
        "data-testid": "mono-header",
        "data-greeting": String(!!props.greeting),
      }),
  };
});

vi.mock("../../monos/ui/MonoComposer", async () => {
  const { createElement } = await import("react");
  return {
    MonoComposer: () => createElement("div", { "data-testid": "mono-composer" }),
  };
});

vi.mock("./SessionUsageSlots", async () => {
  const { createElement } = await import("react");
  return {
    SessionUsageSlots: () =>
      createElement("div", { "data-testid": "usage-slots" }),
    MonoComposerTools: () => null,
    MonoComposerControls: () => null,
  };
});

vi.mock("./DiscussionEmpty", async () => {
  const { createElement } = await import("react");
  return {
    DiscussionEmpty: () => createElement("div", { "data-testid": "discussion" }),
  };
});

vi.mock("./TranscriptPool", () => ({
  PooledTranscript: ({ children }: { children?: unknown }) => children ?? null,
}));
vi.mock("./PromptOutline", () => ({ PromptOutline: () => null }));
vi.mock("./SessionReview", () => ({ SessionReview: () => null }));
vi.mock("./TranscriptFind", () => ({ TranscriptFind: () => null }));
vi.mock("./TranscriptJumpToBottom", () => ({
  TranscriptJumpToBottom: () => null,
}));
vi.mock("./useSessionShellHistory", () => ({
  ShellHistoryScope: {
    Provider: ({ children }: { children?: unknown }) => children ?? null,
  },
}));
vi.mock("../hooks/useTaskListDock", () => ({
  useTaskListDock: () => mocks.taskCardOutside,
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.composer = null;
  mocks.agentTranscript = null;
  mocks.taskCardOutside = false;
  localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  clearComposerDraft("s1");
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const userBlock: Block = { id: "b1", role: "user", text: "hello" };

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "s1",
    harness: "opencode",
    model: "gpt-5",
    modelSettings: {},
    runtimeMode: "supervised",
    title: "Session one",
    cwd: "/repo",
    blocks: [userBlock],
    ...overrides,
  };
}

function layout(
  overrides: Partial<SessionBodyProps["layout"]> = {},
): SessionBodyProps["layout"] {
  return {
    visible: true,
    focused: true,
    composerFocused: true,
    isEmpty: false,
    dockComposer: true,
    remoteSession: false,
    remoteSessionLoading: false,
    remoteSessionStarted: false,
    managed: false,
    showDeckProjectPicker: false,
    reviewHidden: false,
    editingLastTurn: false,
    editLastTurnSupported: false,
    monoComposerUsage: true,
    ...overrides,
  };
}

function transcript(
  overrides: Partial<SessionBodyProps["transcript"]> = {},
): SessionBodyProps["transcript"] {
  return {
    mono: {
      blocks: [],
      historicalBlockIds: undefined,
      hasEarlier: false,
      loadEarlier: async () => undefined,
      reveal: async () => true,
      latest: () => undefined,
      browsingHistory: false,
      viewingOlderPage: false,
      search: undefined,
    },
    messageDeliveries: new Map(),
    workCwd: "/repo",
    reviewUndoLocked: false,
    orchestrationRuns: [],
    jumpVisibility: {
      getSnapshot: () => false,
      subscribe: () => () => false,
      setVisible: () => undefined,
    },
    scope: { current: null },
    scroller: null,
    setScroller: vi.fn(),
    jumpToBottomRef: { current: null },
    recallLastTurnRef: { current: null },
    navigateBlock: vi.fn(async () => true),
    revealBlock: vi.fn(() => true),
    turnRecall: null,
    hasChatBackground: false,
    ...overrides,
  };
}

function composer(
  overrides: Partial<SessionBodyProps["composer"]> = {},
): SessionBodyProps["composer"] {
  return {
    recents: [],
    btw: {
      open: false,
      openWith: vi.fn(),
    } as unknown as SessionBodyProps["composer"]["btw"],
    draftRef: { current: undefined },
    draftAttachmentsRef: { current: undefined },
    dockMotion: {
      centeredRef: { current: null },
      dockedRef: { current: null },
      captureLaunch: vi.fn(),
    },
    ...overrides,
  };
}

function actions(
  overrides: Partial<SessionBodyProps["actions"]> = {},
): SessionBodyProps["actions"] {
  return {
    onFocus: vi.fn(),
    onCwdChange: vi.fn(),
    onBranchChange: vi.fn(),
    onWorktreeChange: vi.fn(async () => undefined),
    onWorkspaceModeChange: vi.fn(),
    onWorktreeBaseChange: vi.fn(),
    onManageWorktrees: vi.fn(),
    onModelChange: vi.fn(),
    onModelSettingsChange: vi.fn(),
    onRuntimeModeChange: vi.fn(),
    onSubmit: vi.fn(),
    onSaveDraft: vi.fn(),
    onRemoveDraft: vi.fn(),
    onStop: vi.fn(),
    onCompactContext: vi.fn(() => true),
    onGoalCommand: vi.fn(),
    onPlaceSessionInFolder: vi.fn(),
    onDeleteQueuedMessage: vi.fn(),
    onEditQueuedMessage: vi.fn(),
    onQueuedMessageEditingChange: vi.fn(),
    onSteerQueuedMessage: vi.fn(),
    onResumeQueue: vi.fn(),
    onUsageLimitResume: vi.fn(),
    onUsageLimitResumeAtReset: vi.fn(),
    onUsageLimitDismiss: vi.fn(),
    onInboxCardDismiss: vi.fn(),
    onLinkedWorkItemUpdateCardDismiss: vi.fn(),
    onNoteCardDismiss: vi.fn(),
    onOpenArtifact: vi.fn(),
    onOpenLinkedWorkItem: vi.fn(),
    onArchiveSession: vi.fn(async () => true),
    onDeleteSession: vi.fn(async () => true),
    onApproval: vi.fn(),
    onQuestionReply: vi.fn(),
    onQuestionInteraction: vi.fn(),
    onOpenFile: vi.fn(),
    onOpenDiff: vi.fn(),
    onCommitChanges: vi.fn(),
    onShowMonoActivity: vi.fn(),
    onOpenMonoSession: vi.fn(),
    onOpenPlan: vi.fn(),
    onBuildPlan: vi.fn(),
    onSecondOpinion: vi.fn(),
    onHandoff: vi.fn(),
    onNewTerminal: vi.fn(),
    onAddToChat: vi.fn(),
    onQuoteConsumed: vi.fn(),
    onModelWelcome: vi.fn(),
    onEditingLastTurnChange: vi.fn(),
    onJumpToBottomReady: vi.fn(),
    onRevealReady: vi.fn(),
    onNavigateReady: vi.fn(),
    ...overrides,
  };
}

function props(overrides: Partial<SessionBodyProps> = {}): SessionBodyProps {
  return {
    session: session(),
    layout: layout(),
    transcript: transcript(),
    composer: composer(),
    actions: actions(),
    ...overrides,
  };
}

function render(input: SessionBodyProps) {
  act(() => root.render(<SessionBody {...input} />));
}

function testIds(): string[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>("[data-testid]"),
  ).map((element) => element.dataset.testid ?? "");
}

describe("SessionBody composition", () => {
  it("keeps transcript, docked composer and Btw sheet in that order", () => {
    render(props());
    const ids = testIds();
    expect(ids.indexOf("agent-transcript")).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf("agent-transcript")).toBeLessThan(
      ids.indexOf("composer"),
    );
    expect(ids.indexOf("composer")).toBeLessThan(ids.indexOf("btw-sheet"));
    expect(
      container
        .querySelector('[data-testid="btw-sheet"]')!
        .getAttribute("data-cwd"),
    ).toBe("/repo");
  });

  it("shows the linked-item notice before the transcript", () => {
    const card: LinkedWorkItemUpdateCard = {
      kind: "pr",
      repo: "acme/app",
      number: 42,
      title: "Update",
      url: "https://github.com/acme/app/pull/42",
      state: "open",
      since: 1,
      updatedAt: 2,
      status: "ready",
      counts: { comments: 0, reviews: 0, commits: 0 },
      entries: [],
      truncated: false,
    };
    render(
      props({ session: session({ linkedWorkItemUpdateCard: card }) }),
    );
    const ids = testIds();
    expect(ids.indexOf("update-notice")).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf("update-notice")).toBeLessThan(
      ids.indexOf("agent-transcript"),
    );
  });

  it("hides the notice when the pane is not focused or asks from Inbox", () => {
    const card: LinkedWorkItemUpdateCard = {
      kind: "pr",
      repo: "acme/app",
      number: 42,
      title: "Update",
      url: "https://github.com/acme/app/pull/42",
      state: "open",
      since: 1,
      updatedAt: 2,
      status: "ready",
      counts: { comments: 0, reviews: 0, commits: 0 },
      entries: [],
      truncated: false,
    };
    render(
      props({
        session: session({ linkedWorkItemUpdateCard: card }),
        layout: layout({ focused: false }),
      }),
    );
    expect(container.querySelector('[data-testid="update-notice"]')).toBeNull();

    render(
      props({
        session: session({
          linkedWorkItemUpdateCard: card,
          inboxAsk: {
            key: "github:acme/app#42",
            title: "Issue",
            url: "https://github.com/acme/app/issues/42",
            provider: "github",
          },
        }),
      }),
    );
    expect(container.querySelector('[data-testid="update-notice"]')).toBeNull();
  });

  it("lands the composer inert while a Btw conversation is open", () => {
    render(props({ composer: composer({ btw: { open: true } as never }) }));
    const dock = container.querySelector<HTMLElement>("[data-session-composer]");
    expect(dock).not.toBeNull();
    expect(dock!.hasAttribute("inert")).toBe(true);
    expect(mocks.composer!.focused).toBe(false);
    expect(mocks.composer!.hotkeys).toBe(false);
  });
});

describe("SessionBody empty and docked composers", () => {
  it("centers the composer on an empty session", () => {
    render(
      props({
        session: session({ blocks: [] }),
        layout: layout({ isEmpty: true, dockComposer: false }),
      }),
    );
    expect(container.querySelector('[data-testid="empty"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="provider-banner"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="composer"]')).not.toBeNull();
    expect(container.querySelector('[data-session-composer]')).not.toBeNull();
    expect(mocks.composer!.shell).toBe(true);
    expect(mocks.composer!.draftWorkspace).toBe(true);
  });

  it("captures the launch before submitting a centered composer", () => {
    const input = props({
      session: session({ blocks: [] }),
      layout: layout({ isEmpty: true, dockComposer: false }),
    });
    render(input);
    act(() => {
      mocks.composer!.onSubmit("hi", [], undefined);
    });
    expect(input.composer.dockMotion.captureLaunch).toHaveBeenCalledTimes(1);
    expect(input.actions.onSubmit).toHaveBeenCalledWith(
      "s1",
      "hi",
      [],
      undefined,
    );
  });

  it("does not capture a launch when the composer is already docked", () => {
    const input = props();
    render(input);
    expect(input.composer.dockMotion.captureLaunch).not.toHaveBeenCalled();
    act(() => {
      mocks.composer!.onSubmit("hi", [], undefined);
    });
    expect(input.composer.dockMotion.captureLaunch).not.toHaveBeenCalled();
  });

  it("pins the task dock above a running turn's composer", () => {
    const tasks: Block = {
      id: "tasks-1",
      role: "tasks",
      text: "",
      taskList: { items: [{ text: "Do it", status: "pending" }] },
    };
    mocks.taskCardOutside = true;
    render(
      props({
        session: session({ blocks: [userBlock, tasks], busy: true }),
      }),
    );
    const ids = testIds();
    expect(ids.indexOf("task-dock")).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf("task-dock")).toBeLessThan(ids.indexOf("composer"));
    expect(mocks.agentTranscript!.latestTaskBlockId).toBe("tasks-1");
  });

  it("keeps an idle turn's task list out of the dock", () => {
    const tasks: Block = {
      id: "tasks-1",
      role: "tasks",
      text: "",
      taskList: { items: [{ text: "Do it", status: "pending" }] },
    };
    mocks.taskCardOutside = true;
    render(props({ session: session({ blocks: [userBlock, tasks] }) }));
    expect(container.querySelector('[data-testid="task-dock"]')).toBeNull();
  });

  it("shows the Mono greeting and not the empty composer for a Mono", () => {
    render(
      props({
        session: session({ blocks: [] }),
        layout: layout({ isEmpty: true, dockComposer: true }),
        transcript: transcript({
          agent: {
            name: "Mono",
            mascot: "ghost",
            color: "indigo",
            projects: [],
          },
        }),
      }),
    );
    expect(
      container
        .querySelector('[data-testid="mono-header"]')!
        .getAttribute("data-greeting"),
    ).toBe("true");
    expect(container.querySelector('[data-testid="empty"]')).toBeNull();
    expect(container.querySelector('[data-testid="mono-composer"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="composer"]')).toBeNull();
  });

  it("shows the discussion hint for an empty Inbox ask", () => {
    render(
      props({
        session: session({
          blocks: [],
          inboxAsk: {
            key: "github:acme/app#42",
            title: "Issue",
            url: "https://github.com/acme/app/issues/42",
            provider: "github",
          },
        }),
        layout: layout({ isEmpty: true, dockComposer: true }),
      }),
    );
    expect(container.querySelector('[data-testid="discussion"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="empty"]')).toBeNull();
  });
});

describe("SessionBody composer mapping", () => {
  it("restores the cached draft before the session seed", () => {
    render(
      props({
        session: session({ blocks: [], composerSeed: "seed" }),
        layout: layout({ isEmpty: true, dockComposer: false }),
        composer: composer({ draftRef: { current: "typed" } }),
      }),
    );
    expect(mocks.composer!.initialDraft).toBe("typed");
  });

  it("drops the seed when an Inbox card owns the composer", () => {
    render(
      props({
        session: session({
          blocks: [],
          composerSeed: "seed",
          inboxCard: {
            key: "github:acme/app#42",
            title: "Issue",
            provider: "github",
            kind: "issue",
            repo: "acme/app",
            number: 42,
            url: "https://github.com/acme/app/issues/42",
          } as never,
        }),
        layout: layout({ isEmpty: true, dockComposer: false }),
      }),
    );
    expect(mocks.composer!.initialDraft).toBeUndefined();
  });

  it("writes draft text and attachments through to the cache", () => {
    render(props());
    act(() => {
      mocks.composer!.onDraftChange("unsent");
      mocks.composer!.onDraftAttachmentsChange([
        { id: "a1", name: "a.txt", mimeType: "text/plain", kind: "text", size: 1 },
      ]);
    });
    expect(getComposerDraft("s1")).toBe("unsent");
    expect(getComposerDraftAttachments("s1")).toHaveLength(1);
  });

  it("maps the model pick to the welcome animation", () => {
    const input = props();
    render(input);
    act(() => {
      mocks.composer!.onModelChange("opencode", "astra");
      mocks.composer!.onModelChange("opencode", "opus-5-5");
      mocks.composer!.onModelChange("opencode", "gpt-5");
    });
    expect(input.actions.onModelChange).toHaveBeenNthCalledWith(
      1,
      "s1",
      "opencode",
      "astra",
    );
    expect(input.actions.onModelWelcome).toHaveBeenNthCalledWith(1, "astra");
    expect(input.actions.onModelWelcome).toHaveBeenNthCalledWith(2, "opus");
    expect(input.actions.onModelWelcome).toHaveBeenNthCalledWith(3, null);
  });

  it("wires approval, question, plan and build callbacks to the session", () => {
    const input = props();
    render(input);
    act(() => {
      mocks.agentTranscript!.onApproval(7, "allow");
      mocks.agentTranscript!.onOpenPlan("plan-1");
      mocks.agentTranscript!.onBuildPlan("plan-1", {
        harness: "opencode",
        model: "gpt-5",
        modelSettings: {},
      });
      mocks.composer!.onQuestionReply(8, { kind: "skipped" });
    });
    expect(input.actions.onApproval).toHaveBeenCalledWith("s1", 7, "allow");
    expect(input.actions.onOpenPlan).toHaveBeenCalledWith("s1", "plan-1");
    expect(input.actions.onBuildPlan).toHaveBeenCalledWith("s1", "plan-1", {
      harness: "opencode",
      model: "gpt-5",
      modelSettings: {},
    });
    expect(input.actions.onQuestionReply).toHaveBeenCalledWith("s1", 8, {
      kind: "skipped",
    });
  });
});
