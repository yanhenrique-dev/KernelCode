import { afterEach, beforeEach, vi } from "vitest";
import { saveLocale } from "../../shared/lib/locale";
import {
  Orchestrator,
  type ControlOutcome,
  type OrchestrationHost,
  type OrchestrationRun,
} from "../../features/orchestration/model/orchestration";
import type { OrchestrationProposal } from "../../features/orchestration/model/orchestrationPlan";
import { newSession } from "../../features/sessions/model/session";

// Run/launch errors are composed from the live locale. The node environment
// has no localStorage store and falls back to the system language, so the
// store is stubbed and the locale pinned.
const localeStore = new Map<string, string>();

export function installOrchestrationTestHooks(): void {
  beforeEach(() => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => localeStore.get(key) ?? null,
      setItem: (key: string, value: string) => void localeStore.set(key, value),
      removeItem: (key: string) => void localeStore.delete(key),
    });
    saveLocale("en");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
}

export function setup() {
  const saved = new Map<string, OrchestrationRun>();
  const store = {
    save: vi.fn(async (run: OrchestrationRun) => {
      saved.set(run.leadId, structuredClone(run));
    }),
    load: vi.fn(async (id: string) => saved.get(id) ?? null),
    enable: vi.fn(
      async () => "/Applications/KernelCode.app/Contents/MacOS/kernelcode",
    ),
    disable: vi.fn(async () => {}),
    scopes: vi.fn(async (cwd: string, files: string[]) =>
      files.map((file) => (file === "." ? cwd : `${cwd}/${file}`)),
    ),
    resolvePath: vi.fn(async (path: string) => path),
  };
  const manager = new Orchestrator(store);
  const lead = { ...newSession("opencode", "/repo"), id: "lead", busy: true };
  const sessions = [lead];
  const completions = new Map<string, (outcome: ControlOutcome) => void>();
  const host: OrchestrationHost = {
    session: (id) => sessions.find((session) => session.id === id),
    sessions: () => sessions,
    choices: () => [
      { harness: "opencode", models: [{ id: "opencode:test", name: "Test" }] },
    ],
    createWorker: vi.fn(async (run, task) => {
      sessions.push({
        ...newSession(task.harness, run.cwd),
        id: task.sessionId,
        busy: false,
      });
      return {
        scratchDir: `/private/var/folders/test/T/kernelcode-worker-${task.sessionId}`,
        workspace: {
          id: `checkout:/worktrees/${task.id}`,
          projectCwd: run.cwd,
          checkoutCwd: `/worktrees/${task.id}`,
          kind: "worktree" as const,
          branch: `mc/orch-${task.id}`,
        },
      };
    }),
    integrateWorker: vi.fn(async () => ({ files: [], alreadyApplied: 0 })),
    cleanupWorker: vi.fn(async () => true),
    submit: vi.fn((id, _text, done) => {
      const session = sessions.find((session) => session.id === id)!;
      session.busy = true;
      completions.set(id, (outcome) => {
        session.busy = false;
        done(outcome);
      });
    }),
    stop: vi.fn(async (id) => {
      const session = sessions.find((entry) => entry.id === id);
      if (session) session.busy = false;
    }),
    steer: vi.fn(async () => {}),
    respondApproval: vi.fn(),
    answerQuestion: vi.fn(),
  };
  manager.bind(host);
  let request = 0;
  const call = (
    action: string,
    input: Record<string, unknown> = {},
    id = `request-${++request}`,
  ) => manager.handle("lead", id, action, input);
  const start = async () => {
    lead.busy = false;
    await manager.start("lead", ["opencode"], 2);
    lead.busy = true;
  };
  const delegate = (files: string[], extra = {}) =>
    call("delegate", {
      title: "Task",
      prompt: "Implement the bounded change",
      harness: "opencode",
      files,
      ...extra,
    });
  const tasks = () => manager.run("lead")!.tasks;
  const flush = async (turns = 8) => {
    for (let turn = 0; turn < turns; turn += 1)
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
  };
  /**
   * Drain the orchestration event loop, then assert. Unlike `vi.waitFor` this
   * is a fixed barrier: the work is promise- and zero-timer-driven, so every
   * pending turn has run by the time the assertion is evaluated.
   */
  const settled = async (assertion: () => void) => {
    await flush();
    assertion();
  };
  return {
    manager,
    store,
    host,
    lead,
    saved,
    sessions,
    start,
    call,
    delegate,
    tasks,
    completions,
    settled,
  };
}

export function proposal(): OrchestrationProposal {
  return {
    version: 1,
    leadId: "lead",
    cwd: "/repo",
    request: "Build settings",
    author: { harness: "opencode", model: "opencode:removed", name: "Lead" },
    settings: {
      choices: [{ harness: "opencode", model: "opencode:test", name: "Test" }],
      maxWorkers: 2,
    },
    status: "ready",
    title: "Settings",
    summary: "Split the work",
    tasks: [
      {
        id: "ui",
        title: "UI",
        prompt: "User edited instructions",
        harness: "opencode",
        model: "opencode:test",
        files: ["src/ui"],
        dependsOn: ["types"],
      },
      {
        id: "types",
        title: "Types",
        prompt: "Define the types",
        harness: "opencode",
        model: "opencode:test",
        files: ["src/types"],
        dependsOn: [],
      },
    ],
  };
}
