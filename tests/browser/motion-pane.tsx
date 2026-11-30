import {
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from "react";
import { createRoot } from "react-dom/client";
import { PaneTree } from "../../src/features/workspace/ui/PaneTree";
import type {
  EditorPane,
  LayoutNode,
} from "../../src/features/workspace/model/layout";
import {
  newSession,
  type Block,
  type Session,
} from "../../src/features/sessions/model/session";
import {
  TranscriptPool,
  TranscriptPoolOutlet,
} from "../../src/features/sessions/ui/TranscriptPool";
import {
  applyChatBackground,
  applyChatBackgroundEmptyOpacity,
  applyChatBackgroundFade,
  applyChatBackgroundFixedOnSplit,
  applyChatBackgroundLayout,
  applyChatBackgroundMotion,
  applyChatBackgroundScope,
  applyChatBackgroundSessionOpacity,
  applyInsetLayout,
  initAppearance,
  loadChatBackgroundSource,
} from "../../src/features/settings/model/appearance";
import { saveGlobalChatBackground } from "../../src/features/settings/model/chatBackground/legacy";
import {
  saveTranscriptAnchor,
  saveTranscriptLayout,
} from "../../src/features/settings/model/appearance";
import type { MotionMeasureSummary } from "../../src/shared/lib/motionMeasure";
import "../../src/styles/index.css";

const CHAT_A = "chat-a";
const CHAT_B = "chat-b";
const FILE_PANE = "file-pane";

type Scene = "chat" | "file" | "chat-file" | "chat-chat";
type ContentMode = "short" | "long";
type BackgroundMode = "plain" | "none" | "scanlines" | "gradient-blur";
type Ablation = "none" | "hide-background" | "no-mask" | "no-composer-blur";

const LAYOUTS: Record<Scene, LayoutNode> = {
  chat: { type: "leaf", id: CHAT_A },
  file: { type: "leaf", id: FILE_PANE },
  "chat-file": {
    type: "split",
    id: "split-chat-file",
    dir: "right",
    children: [
      { type: "leaf", id: CHAT_A },
      { type: "leaf", id: FILE_PANE },
    ],
    sizes: [0.5, 0.5],
  },
  "chat-chat": {
    type: "split",
    id: "split-chat-chat",
    dir: "right",
    children: [
      { type: "leaf", id: CHAT_A },
      { type: "leaf", id: CHAT_B },
    ],
    sizes: [0.5, 0.5],
  },
};

const EMPTY_PANE: EditorPane = {
  id: FILE_PANE,
  files: [],
  activeFileId: "",
};

const PROSE = [
  "The slide moves a pane edge across the workspace while the chat keeps its own layout. The reader sees the transcript and the composer move together, not a sequence of separate jumps.",
  "A split opens from the side it was added on. The pane that arrives keeps its full width and rides the moving edge; its neighbour gives up space at the same pace, so the seam travels once.",
  "A background image lives inside the chat pane. Its layer is sized from the pane, which means the drawn image changes scale while the pane is still moving. That is a different cost from moving an empty box.",
  "The composer sits over the artwork with a backdrop filter. Every frame the picture behind it changes, the blur has to be sampled again, even when the text inside the composer has not changed at all.",
  "A transcript is laid out at the current pane width. When the width changes, lines rewrap, list markers move, and the composer's height can change. Freezing the inner width removes that work from the slide.",
  "The frame budget on a 60 Hz display is 16.7 ms. A frame over 20 ms already misses the next opportunity to paint; a frame over 33 ms misses two. The counts in the report use those two lines.",
];

const QUESTION_PROSE = [
  "Walk me through how the split animation is put together. I want the pieces that run per frame, not the final values.",
  "Which part of the chat background changes while the pane is moving, and what has to be redrawn because of it?",
  "Compare the cost of reflowing the neighbour against moving a composited box. What evidence would separate the two?",
  "Does the composer's blur depend on the picture behind it, or can the browser reuse the previous result?",
  "What happens to a long transcript when the pane width changes at the start of the slide?",
];

function buildBlocks(id: string, turns: number, long: boolean): Block[] {
  const blocks: Block[] = [];
  for (let turn = 0; turn < turns; turn++) {
    blocks.push({
      id: `${id}-user-${turn}`,
      role: "user",
      text: `${QUESTION_PROSE[turn % QUESTION_PROSE.length]} (${turn + 1})`,
    });
    const paragraphs = long ? 6 : 2;
    const parts: string[] = [`## Answer ${turn + 1}`, ""];
    for (let paragraph = 0; paragraph < paragraphs; paragraph++) {
      parts.push(
        PROSE[(turn + paragraph) % PROSE.length],
        "",
        "- The pane box and the pane content are separate layout boxes.",
        "- The background layer is positioned from the pane, so its image scale follows the pane.",
        "- The transcript is laid out from the content width, so it rewraps when the content width changes.",
        "",
      );
    }
    blocks.push({
      id: `${id}-assistant-${turn}`,
      role: "assistant",
      text: parts.join("\n"),
    });
  }
  return blocks;
}

function makeSession(id: string, title: string, mode: ContentMode): Session {
  const base = newSession("opencode", "/fixture/project");
  return {
    ...base,
    id,
    title,
    blocks: buildBlocks(id, mode === "long" ? 30 : 8, mode === "long"),
    branch: "main",
  };
}

const noop = () => {};
const noopFalse = () => false;

const callbacks = {
  onFocus: noop,
  onClose: noop,
  onSelectFile: noop,
  onCloseFile: noop,
  onCloseOtherFiles: noop,
  onReorderFiles: noop,
  onFileDirtyChange: noop,
  onFileErrorCountChange: noop,
  onRatio: noop,
  onCwdChange: noop,
  onBranchChange: noop,
  onWorkspaceModeChange: noop,
  onWorktreeBaseChange: noop,
  onModelChange: noop,
  onModelSettingsChange: noop,
  onRuntimeModeChange: noop,
  onSaveDraft: noop,
  onRemoveDraft: noop,
  onSubmit: noop,
  onStop: noop,
  onCompactContext: noopFalse,
  onPlaceSessionInFolder: noop,
  onDeleteQueuedMessage: noop,
  onEditQueuedMessage: noop,
  onQueuedMessageEditingChange: noop,
  onSteerQueuedMessage: noop,
  onResumeQueue: noop,
  onUsageLimitResume: noop,
  onUsageLimitResumeAtReset: noop,
  onUsageLimitDismiss: noop,
  onApproval: noop,
  onQuestionReply: noop,
  onOpenFile: noop,
  onOpenDiff: noop,
  onOpenPlan: noop,
  onUpdatePlan: noop,
  onBuildPlan: noop,
  onMovePane: noop,
  onDetachPane: noop,
  onNewTerminal: noop,
} satisfies Partial<ComponentProps<typeof PaneTree>>;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function settle(ms = 60) {
  await nextFrame();
  await nextFrame();
  await sleep(ms);
}

function percentile(values: readonly number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * ratio;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function round(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return 0;
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function stats(values: readonly number[]) {
  if (!values.length) return { count: 0, median: 0, p95: 0, max: 0, mean: 0 };
  return {
    count: values.length,
    median: round(percentile(values, 0.5)),
    p95: round(percentile(values, 0.95)),
    max: round(Math.max(...values)),
    mean: round(values.reduce((sum, value) => sum + value, 0) / values.length),
  };
}

function groupStats(samples: readonly MotionMeasureSummary[]) {
  if (!samples.length) return null;
  const intervals = samples.flatMap((sample) => sample.rawIntervalsMs);
  const actual = samples.map((sample) => sample.actualDurationMs);
  const frames = samples.map((sample) => sample.frames);
  const starts = samples.map((sample) => sample.startDelayMs);
  const over20 = intervals.filter((value) => value > 20).length;
  const over33 = intervals.filter((value) => value > 33).length;
  return {
    samples: samples.length,
    plannedDurationMs: samples[0].plannedDurationMs,
    actualDurationMs: stats(actual),
    plannedDeltaMs: stats(
      samples.map((sample) => sample.actualDurationMs - sample.plannedDurationMs),
    ),
    framesPerSlide: stats(frames),
    intervals: stats(intervals),
    startDelayMs: stats(starts),
    framesOver20Ms: over20,
    framesOver33Ms: over33,
    totalFrames: intervals.length,
    over20Ratio: round(intervals.length ? over20 / intervals.length : 0, 3),
    over33Ratio: round(intervals.length ? over33 / intervals.length : 0, 3),
  };
}

function summarizeRun(samples: readonly MotionMeasureSummary[]) {
  const byKind = new Map<string, MotionMeasureSummary[]>();
  for (const sample of samples) {
    const list = byKind.get(sample.kind) ?? [];
    list.push(sample);
    byKind.set(sample.kind, list);
  }
  return Object.fromEntries(
    [...byKind.entries()].map(([kind, list]) => [kind, groupStats(list)]),
  );
}

function pinChatContent(width: number, height: number) {
  const pane = document.querySelector<HTMLElement>(
    `[data-pane-id="${CHAT_A}"]`,
  );
  const content = pane?.querySelector<HTMLElement>(
    ":scope > [data-pane-content]",
  );
  if (!pane || !content) return;
  content.dataset.motionPinned = "true";
  content.style.flex = "none";
  content.style.width = `${Math.round(width)}px`;
  content.style.height = `${Math.round(height)}px`;
}

function pinChatContentCurrent() {
  const pane = document.querySelector<HTMLElement>(
    `[data-pane-id="${CHAT_A}"]`,
  );
  if (!pane) return;
  const box = pane.getBoundingClientRect();
  pinChatContent(box.width, box.height);
}

function unpinChatContent() {
  const pane = document.querySelector<HTMLElement>(
    `[data-pane-id="${CHAT_A}"]`,
  );
  const content = pane?.querySelector<HTMLElement>(
    ":scope > [data-pane-content]",
  );
  if (!content || content.dataset.motionPinned !== "true") return;
  delete content.dataset.motionPinned;
  content.style.removeProperty("flex");
  content.style.removeProperty("width");
  content.style.removeProperty("height");
}

function waitForSample(timeout = 2500) {
  return new Promise<MotionMeasureSummary | null>((resolve) => {
    let done = false;
    const finish = (value: MotionMeasureSummary | null) => {
      if (done) return;
      done = true;
      window.removeEventListener("kernelcode:motion-measure", onSample);
      window.clearTimeout(timer);
      resolve(value);
    };
    const onSample = (event: Event) => {
      finish((event as CustomEvent<MotionMeasureSummary>).detail);
    };
    const timer = window.setTimeout(() => finish(null), timeout);
    window.addEventListener("kernelcode:motion-measure", onSample);
  });
}

function backgroundReady() {
  const root = document.documentElement;
  return (
    root.classList.contains("chat-background-effect-ready") ||
    !root.classList.contains("has-chat-background")
  );
}

async function waitForBackground(timeout = 15000) {
  const started = performance.now();
  while (performance.now() - started < timeout) {
    if (backgroundReady()) {
      await settle(60);
      return true;
    }
    await sleep(50);
  }
  return false;
}

function setBackground(mode: BackgroundMode) {
  const source =
    mode === "none"
      ? ({ kind: "none" } as const)
      : ({ kind: "image", path: "/fixture/motion-background.png" } as const);
  const effect = mode === "none" ? "none" : mode === "plain" ? "none" : mode;
  saveGlobalChatBackground({
    v: 1,
    source,
    effect,
    opacity: { empty: 0.42, session: 0.36 },
    scope: "all",
    fade: 1,
    fit: "cover",
    zoom: 1,
    focal: { x: 0.5, y: 0.5 },
    mirror: false,
    motion: { kind: "none", pauseWhenUnfocused: true },
  });
  applyChatBackground(loadChatBackgroundSource());
  applyChatBackgroundEmptyOpacity(0.42);
  applyChatBackgroundSessionOpacity(0.36);
  applyChatBackgroundFade(1);
  applyChatBackgroundScope("all");
  applyChatBackgroundLayout({
    fit: "cover",
    zoom: 1,
    focal: { x: 0.5, y: 0.5 },
    mirror: false,
  });
  applyChatBackgroundMotion({ kind: "none", pauseWhenUnfocused: true });
  window.dispatchEvent(
    new Event("kernelcode:chat-background-path-change"),
  );
}

type GroupOptions = {
  name: string;
  base: Scene;
  target: Scene;
  cycles?: number;
  mode?: ContentMode;
  background?: BackgroundMode;
  ablation?: Ablation;
  inset?: boolean;
  pinNeighbor?: boolean;
  pinMode?: "final" | "current";
  slidePin?: "final" | "current" | "column" | "none";
  slideResize?: "defer" | "eager";
  slideBackground?: "workspace";
  layers?: boolean;
  close?: boolean;
  warmup?: number;
};

type HoldOptions = {
  base: Scene;
  target: Scene;
  progress: number;
  mode?: ContentMode;
  background?: BackgroundMode;
  slidePin?: "final" | "current" | "column" | "none";
  slideResize?: "defer" | "eager";
  slideBackground?: "workspace";
};

type HarnessApi = {
  ready: boolean;
  env: () => Record<string, unknown>;
  setBackground: (mode: BackgroundMode) => Promise<void>;
  setAblation: (name: Ablation) => Promise<void>;
  setInset: (value: boolean) => Promise<void>;
  rest: (scene?: Scene) => Promise<void>;
  runGroup: (options: GroupOptions) => Promise<Record<string, unknown>>;
  holdSlide: (options: HoldOptions) => Promise<Record<string, unknown>>;
  dom: () => Record<string, unknown>;
  errors: () => string[];
  clear: () => void;
};

declare global {
  interface Window {
    motionHarness?: HarnessApi;
  }
}

const errors: string[] = [];
window.addEventListener("error", (event) => {
  errors.push(`error: ${event.message}`);
});
window.addEventListener("unhandledrejection", (event) => {
  errors.push(`rejection: ${String(event.reason)}`);
});

// Everything native is inert in this page; the benchmark build aliases the
// Tauri core to `tauriFixture`, which routes commands here.
const EMPTY: Record<string, unknown> = {
  list_project_files: [],
  list_dir: [],
  list_skills: [],
  list_external_editors: [],
  stat_files: [],
  clipboard_file_paths: [],
  git_locate_files: [],
  git_commit_files: [],
  fs_watch: [],
  mcp_discover: [],
  session_checkpoint_status: { files: [] },
  pty_status: { foreground: null },
  git_branches: { current: "main", local: ["main"], remote: [] },
  git_pr_status: null,
  resolve_project_location: null,
  performance_prefs: { reducedMotion: false, glass: false },
  session_usage: null,
  session_usage_limit: null,
  context_usage: null,
};
const fixtureInvoke = async (command: string) => {
  if (command === "plugin:event|listen") return 0;
  if (command === "plugin:event|unlisten") return;
  if (command === "control_load") return null;
  if (command in EMPTY) return EMPTY[command];
  return null;
};
Object.assign(window, {
  workspaceInvoke: fixtureInvoke,
  __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
  __TAURI_INTERNALS__: {
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main" },
    },
    transformCallback: () => 0,
    invoke: fixtureInvoke,
  },
});

localStorage.setItem("kernelcode.locale", "en");
localStorage.setItem("kernelcode.measureMotion", "1");
localStorage.removeItem("kernelcode.measureMotionLayers");
saveTranscriptAnchor(true);
saveTranscriptLayout("chat");
document.documentElement.dataset.effects = "full";

saveGlobalChatBackground({
  v: 1,
  source: { kind: "image", path: "/fixture/motion-background.png" },
  effect: "none",
  opacity: { empty: 0.42, session: 0.36 },
  scope: "all",
  fade: 1,
  fit: "cover",
  zoom: 1,
  focal: { x: 0.5, y: 0.5 },
  mirror: false,
  motion: { kind: "none", pauseWhenUnfocused: true },
});
initAppearance();

function App() {
  const [scene, setScene] = useState<Scene>("chat");
  const [focusId, setFocusId] = useState(CHAT_A);
  const [contentMode, setContentMode] = useState<ContentMode>("short");
  const pool = useMemo(() => new TranscriptPool(), []);
  const chatA = useMemo(
    () => makeSession(CHAT_A, "Chat A", contentMode),
    [contentMode],
  );
  const chatB = useMemo(() => makeSession(CHAT_B, "Chat B", "short"), []);
  const sessions = useMemo(() => [chatA, chatB], [chatA, chatB]);
  const editorPanes = useMemo(
    () =>
      scene === "chat-file" || scene === "file" ? [EMPTY_PANE] : [],
    [scene],
  );
  const layout = LAYOUTS[scene];

  useEffect(() => {
    const api: HarnessApi = {
      ready: false,
      env: () => ({
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
        devicePixelRatioUnrounded: window.devicePixelRatio,
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        hasFocus: document.hasFocus(),
        visibility: document.visibilityState,
        reducedMotion: window.matchMedia?.(
          "(prefers-reduced-motion: reduce)",
        ).matches,
        backgroundReady: backgroundReady(),
        backgroundEffect: document.documentElement.classList.contains(
          "chat-background-gradient-blur",
        )
          ? "gradient-blur"
          : "other",
        effects: document.documentElement.dataset.effects,
        history: window.__kernelcodeMotion?.length ?? 0,
      }),
      setBackground: async (mode) => {
        setBackground(mode);
        await waitForBackground();
      },
      setAblation: async (name) => {
        document.documentElement.dataset.motionAblate = name;
        await settle(80);
      },
      setInset: async (value) => {
        applyInsetLayout(value);
        await settle(120);
      },
      rest: async (nextScene = "chat") => {
        document.documentElement.dataset.motionAblate = "none";
        localStorage.removeItem("kernelcode.paneSlideHold");
        applyInsetLayout(false);
        setBackground("plain");
        setContentMode("short");
        setScene(nextScene);
        setFocusId(nextScene === "chat" ? CHAT_A : FILE_PANE);
        await waitForBackground();
        await settle(700);
      },
      runGroup: async (options) => {
        const cycles = options.cycles ?? 10;
        const close = options.close ?? true;
        localStorage.setItem("kernelcode.measureMotion", "1");
        localStorage.removeItem("kernelcode.paneSlideHold");
        if (options.layers)
          localStorage.setItem("kernelcode.measureMotionLayers", "1");
        else localStorage.removeItem("kernelcode.measureMotionLayers");
        document.documentElement.dataset.motionAblate =
          options.ablation ?? "none";
        applyInsetLayout(!!options.inset);
        setBackground(options.background ?? "plain");
        setContentMode(options.mode ?? "short");
        setScene(options.base);
        setFocusId(options.base === "file" ? FILE_PANE : CHAT_A);
        if (options.slidePin)
          localStorage.setItem("kernelcode.paneSlidePin", options.slidePin);
        else localStorage.setItem("kernelcode.paneSlidePin", "none");
        if (options.slideResize)
          localStorage.setItem(
            "kernelcode.paneSlideResize",
            options.slideResize,
          );
        else localStorage.setItem("kernelcode.paneSlideResize", "eager");
        applyChatBackgroundFixedOnSplit(
          options.slideBackground === "workspace",
        );
        await waitForBackground();
        await settle(700);
        const pinFor = (next: Scene) => {
          if (!options.pinNeighbor) return undefined;
          if (!options.base.includes("chat")) return undefined;
          if (next === "chat") return 1;
          if (next === "chat-file" || next === "chat-chat") return 0.5;
          return undefined;
        };
        const resetToBase = async () => {
          setScene(options.base);
          setFocusId(options.base === "file" ? FILE_PANE : CHAT_A);
          await settle(180);
        };
        const transition = async (next: Scene) => {
          const fraction = pinFor(next);
          if (fraction != null) {
            if (options.pinMode === "current") pinChatContentCurrent();
            else {
              const tree = document
                .querySelector<HTMLElement>("[data-pane-id]")
                ?.parentElement?.getBoundingClientRect();
              if (tree) pinChatContent(tree.width * fraction, tree.height);
            }
          }
          const samplePromise = waitForSample();
          setScene(next);
          setFocusId(next === "file" ? FILE_PANE : CHAT_A);
          const sample = await samplePromise;
          if (fraction != null) unpinChatContent();
          await settle(80);
          return sample;
        };
        const warmup = options.warmup ?? 1;
        for (let cycle = 0; cycle < warmup; cycle++) {
          await transition(options.target);
          if (close) await transition(options.base);
          else await resetToBase();
        }
        await settle(250);
        const samples: MotionMeasureSummary[] = [];
        const onSample = (event: Event) => {
          samples.push((event as CustomEvent<MotionMeasureSummary>).detail);
        };
        window.addEventListener("kernelcode:motion-measure", onSample);
        try {
          for (let cycle = 0; cycle < cycles; cycle++) {
            const openSample = await transition(options.target);
            if (!openSample) errors.push(`no sample for ${options.name} open ${cycle}`);
            if (close) {
              const closeSample = await transition(options.base);
              if (!closeSample)
                errors.push(`no sample for ${options.name} close ${cycle}`);
            } else {
              await resetToBase();
            }
          }
        } finally {
          unpinChatContent();
          window.removeEventListener("kernelcode:motion-measure", onSample);
          setScene(options.base);
          setFocusId(options.base === "file" ? FILE_PANE : CHAT_A);
          await settle(250);
        }
        return {
          name: options.name,
          options: {
            ...options,
            cycles,
            close,
            warmup,
          },
          ...summarizeRun(samples),
          runs: samples.map((sample) => ({
            kind: sample.kind,
            plannedDurationMs: sample.plannedDurationMs,
            actualDurationMs: sample.actualDurationMs,
            startDelayMs: sample.startDelayMs,
            frames: sample.frames,
            intervals: sample.intervals,
            framesOver20Ms: sample.framesOver20Ms,
            framesOver33Ms: sample.framesOver33Ms,
            rawIntervalsMs: sample.rawIntervalsMs,
            detail: sample.detail,
            ...(sample.layers ? { layers: sample.layers } : {}),
          })),
        };
      },
      holdSlide: async (options) => {
        localStorage.removeItem("kernelcode.measureMotionLayers");
        localStorage.removeItem("kernelcode.paneSlideHold");
        document.documentElement.dataset.motionAblate = "none";
        applyInsetLayout(false);
        setBackground(options.background ?? "plain");
        setContentMode(options.mode ?? "short");
        setScene(options.base);
        setFocusId(options.base === "file" ? FILE_PANE : CHAT_A);
        if (options.slidePin)
          localStorage.setItem("kernelcode.paneSlidePin", options.slidePin);
        else localStorage.setItem("kernelcode.paneSlidePin", "none");
        if (options.slideResize)
          localStorage.setItem(
            "kernelcode.paneSlideResize",
            options.slideResize,
          );
        else localStorage.setItem("kernelcode.paneSlideResize", "eager");
        applyChatBackgroundFixedOnSplit(
          options.slideBackground === "workspace",
        );
        await waitForBackground();
        await settle(700);
        localStorage.setItem(
          "kernelcode.paneSlideHold",
          String(options.progress),
        );
        setScene(options.target);
        setFocusId(options.target === "file" ? FILE_PANE : CHAT_A);
        await settle(160);
        return {
          progress: options.progress,
          sliding: document.querySelectorAll("[data-pane-sliding]").length,
        };
      },
      dom: () => ({
        panes: [...document.querySelectorAll<HTMLElement>("[data-pane-id]")].map(
          (pane) => ({
            id: pane.dataset.paneId,
            leaving: pane.hasAttribute("data-pane-leaving"),
            rect: pane.getBoundingClientRect().toJSON(),
            content: (
              pane.querySelector<HTMLElement>(
                ":scope > [data-pane-content]",
              )?.getBoundingClientRect() ?? null
            )?.toJSON(),
            sessions: [...pane.querySelectorAll("[data-session-drop]")].map(
              (element) => element.getAttribute("data-session-drop"),
            ),
          }),
        ),
        backgrounds: document.querySelectorAll(
          ".chat-background-layer, .gradient-blur-background",
        ).length,
        compositors: document.querySelectorAll("[data-composer-box]").length,
        nodes: document.querySelectorAll("*").length,
        tree: document
          .querySelector("[data-pane-id]")
          ?.parentElement?.getBoundingClientRect()
          .toJSON(),
      }),
      errors: () => [...errors],
      clear: () => {
        if (window.__kernelcodeMotion) window.__kernelcodeMotion.length = 0;
      },
    };
    window.motionHarness = api;
    void waitForBackground().then(() => {
      api.ready = true;
    });
  }, []);

  return (
    <>
      <PaneTree
        {...callbacks}
        visible
        layout={layout}
        sessions={sessions}
        editorPanes={editorPanes}
        dirtyFileIds={new Set()}
        fileErrorCounts={new Map()}
        focusedId={focusId}
        composerFocused={false}
        recents={[]}
        hideProjectPicker
        onFocus={setFocusId}
        transcriptPool={pool}
      />
      <TranscriptPoolOutlet pool={pool} />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
