// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Block, Session } from "../model/session";
import { SessionPane } from "./SessionPane";
import type { SessionPaneProps } from "./sessionPaneProps";
import type { SessionBodyProps } from "./sessionBodyProps";

const mocks = vi.hoisted(() => ({
  body: null as SessionBodyProps | null,
  remote: null as Record<string, any> | null,
  runs: [] as unknown[],
  mono: null as null | { id: string; name: string; mascot: string; color: string; projects: string[] },
}));

vi.mock("./SessionBody", async () => {
  const { createElement } = await import("react");
  return {
    SessionBody: (props: SessionBodyProps) => {
      mocks.body = props;
      return createElement("div", {
        "data-testid": "body",
        "data-empty": String(props.layout.isEmpty),
        "data-dock": String(props.layout.dockComposer),
      });
    },
  };
});

vi.mock("./SessionHeader", async () => {
  const { createElement } = await import("react");
  return {
    SessionHeader: (props: { session: { title: string }; layout: { inSplit: boolean; focused: boolean } }) =>
      createElement("div", {
        "data-testid": "header",
        "data-title": props.session.title,
        "data-split": String(props.layout.inSplit),
        "data-focused": String(props.layout.focused),
      }),
  };
});

vi.mock("./BtwSheet", () => ({
  useBtwConversation: () => ({ open: false, openWith: vi.fn() }),
}));

vi.mock("./AstraWelcome", async () => {
  const { createElement } = await import("react");
  return {
    AstraWelcome: () => createElement("div", { "data-testid": "astra" }),
  };
});

vi.mock("./OpusWelcome", async () => {
  const { createElement } = await import("react");
  return {
    OpusWelcome: () => createElement("div", { "data-testid": "opus" }),
  };
});

vi.mock("../../settings/ui/GradientBlurBackground", async () => {
  const { createElement } = await import("react");
  return {
    GradientBlurBackground: () =>
      createElement("div", { "data-testid": "gradient-blur" }),
  };
});

vi.mock("../../connections/ui/RemoteSession", async () => {
  const { createElement } = await import("react");
  return {
    RemoteSession: (props: Record<string, any>) => {
      mocks.remote = props;
      return createElement(
        "div",
        { "data-testid": "remote", "data-visible": String(props.visible) },
        props.render({
          remoteSession: true,
          remoteSessionLoading: true,
          remoteSessionStarted: true,
          remoteFeatures: { attachments: true, plan: true, draft: true },
          allowedModelHarnesses: ["opencode"],
        }),
      );
    },
  };
});

vi.mock("../../orchestration/model/orchestration", () => ({
  orchestrator: {
    subscribe: () => () => undefined,
    snapshot: () => mocks.runs,
    hydrate: vi.fn(async () => undefined),
  },
  orchestrationCheckoutCwd: () => "",
  sameCheckout: () => false,
}));

vi.mock("../../monos/hooks/useMonoTranscript", () => ({
  useMonoTranscript: () => ({
    blocks: [],
    historicalBlockIds: undefined,
    hasEarlier: false,
    loadEarlier: async () => undefined,
    reveal: async () => true,
    latest: () => undefined,
    browsingHistory: false,
    viewingOlderPage: false,
    search: undefined,
  }),
}));

vi.mock("../../monos/model/mono", () => ({
  monoForSession: () => mocks.mono,
  monoLook: (mono: { name: string; mascot: string; color: string }) => ({
    name: mono.name,
    mascot: mono.mascot,
    color: mono.color,
    projects: [],
  }),
  monosSnapshot: () => "",
  subscribeMonos: () => () => undefined,
}));

vi.mock("../../monos/model/monoBackground", () => ({
  monoChatBackground: () => null,
}));

let root: Root;
let container: HTMLDivElement;

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.body = null;
  mocks.remote = null;
  mocks.mono = null;
  localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const block: Block = { id: "b1", role: "user", text: "hello" };

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "s1",
    harness: "opencode",
    model: "gpt-5",
    modelSettings: {},
    runtimeMode: "supervised",
    title: "Session one",
    cwd: "/repo",
    blocks: [block],
    ...overrides,
  };
}

function props(overrides: Partial<SessionPaneProps> = {}): SessionPaneProps {
  return {
    session: session(),
    visible: true,
    focused: true,
    inSplit: false,
    composerFocused: true,
    recents: [],
    onFocus: vi.fn(),
    onClose: vi.fn(),
    onCwdChange: vi.fn(),
    onBranchChange: vi.fn(),
    onWorkspaceModeChange: vi.fn(),
    onWorktreeBaseChange: vi.fn(),
    onModelChange: vi.fn(),
    onModelSettingsChange: vi.fn(),
    onRuntimeModeChange: vi.fn(),
    onSubmit: vi.fn(),
    onSaveDraft: vi.fn(),
    onRemoveDraft: vi.fn(),
    onStop: vi.fn(),
    onCompactContext: vi.fn(() => true),
    onPlaceSessionInFolder: vi.fn(),
    onDeleteQueuedMessage: vi.fn(),
    onEditQueuedMessage: vi.fn(),
    onQueuedMessageEditingChange: vi.fn(),
    onSteerQueuedMessage: vi.fn(),
    onResumeQueue: vi.fn(),
    onUsageLimitResume: vi.fn(),
    onUsageLimitResumeAtReset: vi.fn(),
    onUsageLimitDismiss: vi.fn(),
    onApproval: vi.fn(),
    onQuestionReply: vi.fn(),
    onOpenFile: vi.fn(),
    onOpenDiff: vi.fn(),
    onOpenPlan: vi.fn(),
    onBuildPlan: vi.fn(),
    onNewTerminal: vi.fn(),
    ...overrides,
  };
}

function render(input: SessionPaneProps) {
  act(() => root.render(<SessionPane {...input} />));
}

function header(): HTMLElement {
  return container.querySelector<HTMLElement>('[data-testid="header"]')!;
}

describe("SessionPane view", () => {
  it("renders the empty pane with a centered composer and no dock", () => {
    render(props({ session: session({ blocks: [] }) }));
    expect(container.firstElementChild).not.toBeNull();
    expect(
      container.firstElementChild!.getAttribute("data-session-drop"),
    ).toBe("s1");
    expect(
      container.firstElementChild!.getAttribute("data-session-empty"),
    ).toBe("true");
    expect(
      container.firstElementChild!.getAttribute("data-project-chat-background"),
    ).toBe("false");
    expect(
      container.querySelector(".chat-background-layer"),
    ).not.toBeNull();
    expect(header().dataset.title).toBe("Session one");
    expect(mocks.body!.layout.isEmpty).toBe(true);
    expect(mocks.body!.layout.dockComposer).toBe(false);
    expect(mocks.body!.composer.dockMotion).toBeDefined();
  });

  it("docks the composer for a non-empty session", () => {
    render(props());
    expect(mocks.body!.layout.isEmpty).toBe(false);
    expect(mocks.body!.layout.dockComposer).toBe(true);
    expect(
      container.firstElementChild!.getAttribute("data-session-empty"),
    ).toBe("false");
  });

  it("keeps a saved draft out of the dock and hides the review card", () => {
    const draft: Block = {
      id: "draft-1",
      role: "user",
      text: "unsent",
      draft: true,
    };
    render(props({ session: session({ blocks: [draft] }) }));
    expect(mocks.body!.layout.dockComposer).toBe(false);
    expect(mocks.body!.layout.reviewHidden).toBe(true);
    expect(mocks.body!.transcript.draftBlock?.id).toBe("draft-1");
  });

  it("docks an empty Inbox ask", () => {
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
      }),
    );
    expect(mocks.body!.layout.dockComposer).toBe(true);
    expect(mocks.body!.layout.reviewHidden).toBe(true);
  });

  it("strips the harness prefix from the header title", () => {
    render(props({ session: session({ title: "opencode · Fix parser" }) }));
    expect(header().dataset.title).toBe("Fix parser");
    expect(header().dataset.split).toBe("false");
    expect(header().dataset.focused).toBe("true");
  });

  it("passes the pane metadata the transcript and review need", () => {
    render(
      props({
        session: session({ worktreeCwd: "/repo/worktree" }),
        reviewUndoLocked: true,
        monoActivityTurnId: "turn-9",
        monoLaunchedSessions: new Map(),
        openMonoSessionId: "launched-1",
      }),
    );
    expect(mocks.body!.transcript.workCwd).toBe("/repo/worktree");
    expect(mocks.body!.transcript.reviewUndoLocked).toBe(true);
    expect(mocks.body!.transcript.activeWorkTurnId).toBe("turn-9");
    expect(mocks.body!.transcript.openSessionId).toBe("launched-1");
    expect(mocks.body!.transcript.launchedSessions).toBeInstanceOf(Map);
    expect(mocks.body!.transcript.jumpVisibility).toBeDefined();
    expect(mocks.body!.actions.onApproval).toBeTypeOf("function");
  });

  it("plays the Astra and Opus welcomes only while visible", () => {
    const input = props();
    render(input);
    act(() => mocks.body!.actions.onModelWelcome("astra"));
    expect(container.querySelector('[data-testid="astra"]')).not.toBeNull();

    act(() => mocks.body!.actions.onModelWelcome("opus"));
    expect(container.querySelector('[data-testid="astra"]')).toBeNull();
    expect(container.querySelector('[data-testid="opus"]')).not.toBeNull();

    render({ ...input, visible: false });
    expect(container.querySelector('[data-testid="opus"]')).toBeNull();
  });
});

describe("SessionPane remote dispatch", () => {
  it("hands a remote project to RemoteSession and docks its loading local pane", () => {
    render(props({ session: session({ cwd: "remote://host/repo", blocks: [] }) }));
    expect(container.querySelector('[data-testid="remote"]')).not.toBeNull();
    expect(mocks.remote!.visible).toBe(true);
    expect(mocks.remote!.shell.cwd).toBe("remote://host/repo");
    expect(mocks.body!.layout.remoteSession).toBe(true);
    expect(mocks.body!.layout.remoteSessionLoading).toBe(true);
    expect(mocks.body!.layout.dockComposer).toBe(true);
    expect(mocks.body!.layout.reviewHidden).toBe(true);
  });

  it("renders the Mono's body with its own agent look", () => {
    mocks.mono = {
      id: "mono-1",
      name: "Mono",
      mascot: "ghost",
      color: "indigo",
      projects: [],
    };
    render(props({ session: session({ blocks: [] }) }));
    expect(mocks.body!.layout.dockComposer).toBe(true);
    expect(mocks.body!.transcript.agent?.name).toBe("Mono");
  });
});
