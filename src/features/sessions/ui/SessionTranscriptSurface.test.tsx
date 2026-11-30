// @vitest-environment happy-dom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LinkedWorkItemUpdateCard } from "../../inbox/model/linkedWorkItemActivity";
import type { MonoLook } from "../../monos/model/mono";
import type { LinkedWorkItem, Session } from "../model/session";
import { SessionTranscriptSurface } from "./SessionTranscriptSurface";
import type {
  SessionBodyActions,
  SessionBodyLayout,
  SessionBodyTranscript,
} from "./sessionBodyProps";

const mocks = vi.hoisted(() => ({
  find: null as Record<string, any> | null,
  notice: null as Record<string, any> | null,
  jump: null as Record<string, any> | null,
  outlineEnabled: true,
  markSeen: vi.fn(),
}));

vi.mock("./SessionTranscriptView", async () => {
  const { createElement } = await import("react");
  return {
    SessionTranscriptView: () =>
      createElement("div", { "data-testid": "transcript" }),
  };
});

vi.mock("./SessionTranscriptEmpty", async () => {
  const { createElement } = await import("react");
  return {
    SessionTranscriptEmpty: () =>
      createElement("div", { "data-testid": "empty" }),
  };
});

vi.mock("./SessionTranscriptLoading", async () => {
  const { createElement } = await import("react");
  return {
    SessionTranscriptLoading: () =>
      createElement("div", { "data-testid": "loading" }),
  };
});

vi.mock("./TranscriptFind", async () => {
  const { createElement } = await import("react");
  return {
    TranscriptFind: (props: Record<string, any>) => {
      mocks.find = props;
      return createElement("div", { "data-testid": "find" });
    },
  };
});

vi.mock("./PromptOutline", async () => {
  const { createElement } = await import("react");
  return {
    PromptOutline: () => createElement("div", { "data-testid": "outline" }),
  };
});

vi.mock("./TranscriptJumpToBottom", async () => {
  const { createElement } = await import("react");
  return {
    TranscriptJumpToBottom: (props: Record<string, any>) => {
      mocks.jump = props;
      return createElement("div", { "data-testid": "jump" });
    },
  };
});

vi.mock("../../inbox/ui/LinkedWorkItemUpdateNotice", async () => {
  const { createElement } = await import("react");
  return {
    LinkedWorkItemUpdateNotice: (props: Record<string, any>) => {
      mocks.notice = props;
      return props.card
        ? createElement("div", { "data-testid": "notice" })
        : null;
    },
  };
});

vi.mock("../../inbox/model/linkedSessionSeen", () => ({
  markLinkedSessionUpdateSeen: mocks.markSeen,
}));

vi.mock("../../settings/model/displayPrefs", () => ({
  useMessageOutline: () => mocks.outlineEnabled,
}));

type SurfaceProps = ComponentProps<typeof SessionTranscriptSurface>;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.find = null;
  mocks.notice = null;
  mocks.jump = null;
  mocks.outlineEnabled = true;
  mocks.markSeen.mockClear();
  localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const updateCard = (
  overrides: Partial<LinkedWorkItemUpdateCard> = {},
): LinkedWorkItemUpdateCard => ({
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
  ...overrides,
});

const linkedItem: LinkedWorkItem = {
  kind: "pr",
  repo: "acme/app",
  number: 42,
  url: "https://github.com/acme/app/pull/42",
};

const monoLook: MonoLook = {
  name: "Mono",
  mascot: "ghost",
  color: "indigo",
  projects: [],
};

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "s1",
    harness: "opencode",
    model: "gpt-5",
    modelSettings: {},
    runtimeMode: "supervised",
    title: "Session one",
    cwd: "/repo",
    blocks: [{ id: "b1", role: "user", text: "hello" }],
    ...overrides,
  };
}

function layout(
  overrides: Partial<SessionBodyLayout> = {},
): SessionBodyLayout {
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

function mono(
  overrides: Partial<SessionBodyTranscript["mono"]> = {},
): SessionBodyTranscript["mono"] {
  return {
    blocks: [],
    historicalBlockIds: undefined,
    hasEarlier: false,
    loadEarlier: async () => undefined,
    reveal: async () => true,
    latest: vi.fn(),
    browsingHistory: false,
    viewingOlderPage: false,
    search: undefined,
    ...overrides,
  };
}

function transcript(
  overrides: Partial<SessionBodyTranscript> = {},
): SessionBodyTranscript {
  return {
    mono: mono(),
    messageDeliveries: new Map(),
    workCwd: "/repo",
    reviewUndoLocked: false,
    orchestrationRuns: [],
    jumpVisibility: {
      getSnapshot: () => false,
      subscribe: () => () => false,
      setVisible: vi.fn(),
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

function actions(
  overrides: Partial<SessionBodyActions> = {},
): SessionBodyActions {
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

function props(overrides: Partial<SurfaceProps> = {}): SurfaceProps {
  return {
    session: session(),
    layout: layout(),
    transcript: transcript(),
    actions: actions(),
    focusPane: vi.fn(),
    approve: vi.fn(),
    openPlan: vi.fn(),
    buildPlan: vi.fn(),
    latestPlanId: "plan-1",
    latestTaskBlockId: "tasks-1",
    composerProps: {} as SurfaceProps["composerProps"],
    centeredRef: { current: null },
    ...overrides,
  };
}

function render(input: SurfaceProps) {
  act(() => root.render(<SessionTranscriptSurface {...input} />));
}

function testIds(): string[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>("[data-testid]"),
  ).map((element) => element.dataset.testid ?? "");
}

describe("SessionTranscriptSurface composition", () => {
  it("renders notice, transcript, find, outline and jump in that order", () => {
    render(
      props({ session: session({ linkedWorkItemUpdateCard: updateCard() }) }),
    );
    expect(testIds()).toEqual([
      "notice",
      "transcript",
      "find",
      "outline",
      "jump",
    ]);
  });

  it("leaves the slot blank while a remote session starts", () => {
    render(props({ layout: layout({ remoteSessionLoading: true }) }));
    expect(testIds()).toEqual(["loading"]);
  });

  it("shows the empty slot for an empty session", () => {
    render(props({ layout: layout({ isEmpty: true }) }));
    expect(testIds()).toEqual(["empty"]);
  });
});

describe("SessionTranscriptSurface find bar", () => {
  it("hides find for an Inbox ask", () => {
    render(
      props({
        session: session({
          inboxAsk: {
            key: "github:acme/app#42",
            title: "Issue",
            url: "https://github.com/acme/app/issues/42",
            provider: "github",
          },
        }),
      }),
    );
    expect(container.querySelector('[data-testid="find"]')).toBeNull();
  });

  it("moves find left of a loaded linked-item notice", () => {
    render(
      props({ session: session({ linkedWorkItemUpdateCard: updateCard() }) }),
    );
    expect(mocks.find!.side).toBe("left");

    render(
      props({
        session: session({
          linkedWorkItemUpdateCard: updateCard({ status: "loading" }),
        }),
      }),
    );
    expect(mocks.find!.side).toBe("right");

    render(props());
    expect(mocks.find!.side).toBe("right");
  });
});

describe("SessionTranscriptSurface outline and jump", () => {
  it("hides the outline for a Mono or when message marks are off", () => {
    render(props());
    expect(container.querySelector('[data-testid="outline"]')).not.toBeNull();

    mocks.outlineEnabled = false;
    render(props());
    expect(container.querySelector('[data-testid="outline"]')).toBeNull();

    mocks.outlineEnabled = true;
    render(props({ transcript: transcript({ agent: monoLook }) }));
    expect(container.querySelector('[data-testid="outline"]')).toBeNull();
  });

  it("jumps to the end, leaving a Mono's older page first", () => {
    const jump = vi.fn();
    const latest = vi.fn();
    render(
      props({
        transcript: transcript({
          jumpToBottomRef: { current: jump },
          mono: mono({ latest, viewingOlderPage: false }),
        }),
      }),
    );
    act(() => mocks.jump!.onJump());
    expect(jump).toHaveBeenCalledTimes(1);
    expect(latest).not.toHaveBeenCalled();

    const raf = vi.fn((callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal("requestAnimationFrame", raf);
    render(
      props({
        transcript: transcript({
          jumpToBottomRef: { current: jump },
          mono: mono({ latest, viewingOlderPage: true }),
        }),
      }),
    );
    act(() => mocks.jump!.onJump());
    expect(latest).toHaveBeenCalledTimes(1);
    expect(raf).toHaveBeenCalledTimes(1);
    expect(jump).toHaveBeenCalledTimes(2);
  });
});

describe("SessionTranscriptSurface notice", () => {
  it("wires acknowledge, dismiss, discussion and cleanup to the session", () => {
    const input = props({
      session: session({
        linkedWorkItemUpdateCard: updateCard(),
        linkedWorkItem: linkedItem,
      }),
    });
    render(input);
    act(() => {
      mocks.notice!.onAcknowledge();
      mocks.notice!.onDismiss();
      mocks.notice!.onOpenDiscussion();
      mocks.notice!.onAddToChat("quoted text");
      mocks.notice!.onArchiveSession();
      mocks.notice!.onDeleteSession();
    });
    expect(mocks.markSeen).toHaveBeenCalledWith("s1", 2);
    expect(input.actions.onLinkedWorkItemUpdateCardDismiss).toHaveBeenCalledWith(
      "s1",
    );
    expect(input.actions.onOpenLinkedWorkItem).toHaveBeenCalledWith(
      linkedItem,
      "s1",
    );
    expect(input.actions.onAddToChat).toHaveBeenCalledWith(
      "quoted text",
      "plain",
    );
    expect(input.actions.onArchiveSession).toHaveBeenCalledWith("s1", true);
    expect(input.actions.onDeleteSession).toHaveBeenCalledWith("s1");
  });

  it("does not render the notice while the pane is unfocused", () => {
    render(
      props({
        session: session({ linkedWorkItemUpdateCard: updateCard() }),
        layout: layout({ focused: false }),
      }),
    );
    expect(container.querySelector('[data-testid="notice"]')).toBeNull();
  });
});
