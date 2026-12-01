// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PROJECT_MASCOTS } from "../../projects/model/projectMascots";
import { TAB_GROUP_COLORS } from "../../workspace/model/tabGroups";

const ROSTER_KEY = "kernelcode:mono-roster";
const CHANGED_EVENT = "kernelcode:monos-changed";
const OPEN_KEY = "kernelcode:open-mono";

let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function setRoster(value: unknown): void {
  stored.set(ROSTER_KEY, JSON.stringify(value));
}

function question(prompt: string) {
  return {
    id: "q1",
    prompt,
    multiSelect: false,
    allowCustom: false,
    options: [],
  };
}

async function loadMono() {
  vi.resetModules();
  return import("./mono");
}

it("parses a stored roster defensively and keeps the first duplicate id", async () => {
  setRoster([
    {
      id: "kept-1",
      sessionId: "",
      name: "",
      mascot: "skull",
      color: "color-1",
      projects: ["/code/app", "", 7, "/code/app/"],
      showStartedSessionsInSidebar: false,
      useSidebarFolders: true,
      instructions: " ",
      legacyProject: "/code/old",
    },
    { id: "kept-2" },
    { id: "kept-2", name: "Second copy" },
    { id: "not valid" },
    { id: "under_score" },
    null,
    42,
  ]);
  const { listMonos } = await loadMono();

  expect(listMonos()).toEqual([
    {
      id: "kept-1",
      mascot: "skull",
      color: "color-1",
      projects: ["/code/app", "/code/app/"],
      showStartedSessionsInSidebar: false,
      useSidebarFolders: true,
      instructions: " ",
      legacyProject: "/code/old",
    },
    {
      id: "kept-2",
      mascot: PROJECT_MASCOTS[0].name,
      color: TAB_GROUP_COLORS[1],
      projects: [],
    },
  ]);
});

it("returns no Monos for a roster that is not an array", async () => {
  stored.set(ROSTER_KEY, "{not json");
  const { listMonos } = await loadMono();
  expect(listMonos()).toEqual([]);
});

it("updates by id, trims blank identity fields, and dedupes projects", async () => {
  const { createMono, findMono, updateMono } = await loadMono();
  const mono = createMono(["/code/app"]);
  const updated = updateMono(mono.id, (current) => ({
    ...current,
    name: "   ",
    instructions: "",
    projects: [...current.projects, "/code/app/", "/code/site"],
  }));

  expect(updated).toEqual({
    id: mono.id,
    mascot: mono.mascot,
    color: mono.color,
    projects: ["/code/app", "/code/site"],
  });
  expect(findMono(mono.id)).toEqual(updated);
  expect(updateMono("missing", (current) => current)).toBeUndefined();
});

it("keeps a non-blank name exactly as given", async () => {
  const { createMono, saveMonoName, findMono } = await loadMono();
  const mono = createMono();
  saveMonoName(mono.id, "  Scout  ");
  expect(findMono(mono.id)?.name).toBe("  Scout  ");
});

it("swaps only the given Monos among their own places", async () => {
  const { createMono, listMonos, reorderMonos } = await loadMono();
  const a = createMono();
  const b = createMono();
  const c = createMono();
  const d = createMono();

  reorderMonos([d.id, "missing", b.id, d.id]);

  expect(listMonos().map((mono) => mono.id)).toEqual([
    a.id,
    d.id,
    c.id,
    b.id,
  ]);
});

it("dispatches one change event on every roster write", async () => {
  const { createMono, reorderMonos, saveMonoName } = await loadMono();
  const onChange = vi.fn();
  window.addEventListener(CHANGED_EVENT, onChange);

  const first = createMono();
  const second = createMono();
  saveMonoName(first.id, "Scout");
  reorderMonos([second.id, first.id]);

  expect(onChange).toHaveBeenCalledTimes(4);
  window.removeEventListener(CHANGED_EVENT, onChange);
});

it("does not write or notify when a rebase changes nothing", async () => {
  const { createMono, rebaseMonoProjects } = await loadMono();
  createMono(["/code/app"]);
  const before = stored.get(ROSTER_KEY);
  const onChange = vi.fn();
  window.addEventListener(CHANGED_EVENT, onChange);

  rebaseMonoProjects("/code/elsewhere", "/code/renamed");

  expect(stored.get(ROSTER_KEY)).toBe(before);
  expect(onChange).not.toHaveBeenCalled();
  window.removeEventListener(CHANGED_EVENT, onChange);
});

it("reapplies the open Mono's saved id and clears it on undefined", async () => {
  const { loadOpenMono, saveOpenMono } = await loadMono();

  saveOpenMono("mono-1");
  expect(stored.get(OPEN_KEY)).toBe("mono-1");
  expect(loadOpenMono()).toBe("mono-1");

  saveOpenMono(undefined);
  expect(stored.has(OPEN_KEY)).toBe(false);
  expect(loadOpenMono()).toBeUndefined();
});

it("takes a snapshot of the roster and project labels", async () => {
  const { createMono, monosSnapshot, saveMonoName } = await loadMono();
  const mono = createMono();
  const first = monosSnapshot();

  expect(monosSnapshot()).toBe(first);
  saveMonoName(mono.id, "Scout");
  expect(monosSnapshot()).not.toBe(first);
});

it("subscribes and unsubscribes to the roster event", async () => {
  const { createMono, subscribeMonos } = await loadMono();
  const onChange = vi.fn();
  const unsubscribe = subscribeMonos(onChange);

  createMono();
  expect(onChange).toHaveBeenCalledTimes(1);
  unsubscribe();
  createMono();
  expect(onChange).toHaveBeenCalledTimes(1);
});

it("keeps the Mono lookup by conversation id", async () => {
  const { createMono, findMono, isMonoSession, monoForSession, saveMonoSessionId } =
    await loadMono();
  const mono = createMono();

  expect(isMonoSession("chat-1")).toBe(false);
  saveMonoSessionId(mono.id, "chat-1");
  expect(monoForSession("chat-1")?.id).toBe(mono.id);
  expect(isMonoSession("chat-1")).toBe(true);
  expect(findMono("missing")).toBeUndefined();
});

it("labels projects from tab-group overrides and names unnamed Monos", async () => {
  const { createMono, defaultMonoName, monoLook } = await loadMono();
  stored.set(
    "kernelcode:tab-group:labels",
    JSON.stringify({ "/code/app": "App label" }),
  );
  const mono = createMono(["/code/app"]);

  expect(monoLook(mono)).toEqual({
    name: defaultMonoName(mono.mascot),
    mascot: mono.mascot,
    color: mono.color,
    projects: [{ path: "/code/app", name: "App label" }],
  });
  expect(defaultMonoName("mushroom")).toBe("MonoShroom");
  expect(defaultMonoName("ghost")).toBe("MonoGhost");
});

it("uses the provided translator for the project phrase", async () => {
  const { monoProjectsPhrase } = await loadMono();
  const tr = (key: string) => (key === "settings.monos.row.join_and" ? "e" : key);
  const project = (name: string) => ({ path: `/code/${name}`, name });

  expect(monoProjectsPhrase([project("app"), project("site")], tr)).toBe(
    "app e site",
  );
});

it("prefers the pending question over every other needs-you state", async () => {
  const { monoState } = await loadMono();
  const blocks = [
    {
      id: "1",
      role: "assistant" as const,
      text: "",
      tool: { title: "git push" },
      approval: { requestId: 1 },
    },
  ];

  expect(
    monoState({
      blocks,
      busy: true,
      pendingQuestion: {
        requestId: 1,
        title: "  Pick one  ",
        questions: [question("fallback")],
      },
    }),
  ).toEqual({ status: "needs-you", activity: "Pick one" });
  expect(
    monoState({
      blocks,
      busy: true,
      pendingQuestion: {
        requestId: 1,
        title: " ",
        questions: [question("fallback prompt")],
      },
    }),
  ).toEqual({ status: "needs-you", activity: "fallback prompt" });
});

it("reports the latest undecided approval and ignores decided ones", async () => {
  const { monoState } = await loadMono();
  const blocks = [
    {
      id: "1",
      role: "assistant" as const,
      text: "",
      tool: { title: "old" },
      approval: { requestId: 1 },
    },
    {
      id: "2",
      role: "assistant" as const,
      text: "",
      tool: { title: "git push" },
      approval: { requestId: 2 },
    },
    {
      id: "3",
      role: "assistant" as const,
      text: "",
      tool: { title: "decided" },
      approval: { requestId: 3, decided: "allow" as const },
    },
  ];

  expect(monoState({ blocks, busy: true })).toEqual({
    status: "needs-you",
    activity: "Approve git push",
  });
  expect(
    monoState({
      blocks: [
        {
          id: "4",
          role: "assistant" as const,
          text: "",
          tool: { title: "decided" },
          approval: { requestId: 4, decided: "deny" as const },
        },
      ],
      busy: true,
    }),
  ).toEqual({ status: "working", activity: "decided" });
});

it("says it is writing while the last assistant block streams", async () => {
  const { monoState } = await loadMono();
  expect(
    monoState({
      blocks: [
        { id: "1", role: "user", text: "hi" },
        { id: "2", role: "assistant", text: "partial", streaming: true },
      ],
      busy: true,
    }),
  ).toEqual({ status: "working", activity: "Writing a reply" });
});

it("keeps the usage limit behind a removed worktree and approvals", async () => {
  const { monoState } = await loadMono();
  expect(
    monoState({
      blocks: [],
      busy: false,
      usageLimit: { resetsAt: 1 },
    }),
  ).toEqual({ status: "needs-you", activity: "Usage limit reached" });
  expect(
    monoState({
      blocks: [],
      busy: false,
      worktreeRemoved: true,
      pendingQuestion: { requestId: 1, questions: [question("q")] },
    }),
  ).toEqual({ status: "idle" });
});
