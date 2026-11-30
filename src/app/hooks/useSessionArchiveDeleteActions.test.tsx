// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLocale } from "../../shared/lib/locale";
import {
  dialogsCurrent,
  dialogsResetForTests,
  dialogsSettle,
} from "../../shared/lib/dialogs";
import { useSessionArchiveDeleteActions } from "./useSessionArchiveDeleteActions";

type Options = Parameters<typeof useSessionArchiveDeleteActions>[0];

const mono = vi.hoisted(() => ({
  find: vi.fn(),
  look: vi.fn(),
  remove: vi.fn(),
  ask: vi.fn(),
}));

vi.mock("../../features/monos/model/mono", () => ({
  findMono: mono.find,
  monoLook: mono.look,
  removeMono: mono.remove,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ ask: mono.ask }));

let container: HTMLDivElement;
let root: Root;

function renderHook() {
  let value!: ReturnType<typeof useSessionArchiveDeleteActions>;
  function Probe() {
    value = useSessionArchiveDeleteActions(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => value;
}

let options: Options;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveLocale("en");
  dialogsResetForTests();
  mono.find.mockReset().mockReturnValue({ id: "mono-1", sessionId: "session-1" });
  mono.look.mockReset().mockReturnValue({ name: "Studio Mono" });
  mono.remove.mockReset();
  mono.ask.mockReset();
  options = {
    sessionsRef: {
      current: [{ id: "session-1" } as Options["sessionsRef"]["current"][number]],
    },
    tabsRef: { current: [] },
    activeTabIdRef: { current: "tab-1" },
    projectTerminalFocusedRef: { current: false },
    monoViewIdRef: { current: null },
    searchViewOpenRef: { current: false },
    inboxViewOpenRef: { current: false },
    notesViewOpenRef: { current: false },
    automationsViewOpenRef: { current: false },
    settingsOpenRef: { current: false },
    filePickerOpenRef: { current: false },
    whatsNewVersionRef: { current: null },
    lastMonoIdRef: { current: undefined },
    history: [],
    onArchiveHistorySession: vi.fn(async () => true),
    onRemoveHistorySession: vi.fn(async () => true),
    openSessionDeleteDialog: vi.fn(async () => true),
    closeMonoView: vi.fn(),
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("session and Mono deletion dialogs", () => {
  it("uses the app dialog for Mono deletion and honours cancel", async () => {
    const hook = renderHook();
    let done!: Promise<void>;
    act(() => {
      done = hook().onDeleteMono("mono-1");
    });

    const dialog = dialogsCurrent();
    expect(dialog?.mode).toBe("confirm");
    expect(dialog?.title).toBe("Delete Studio Mono");
    expect(dialog?.text).toContain("Studio Mono");
    expect(dialog?.okLabel).toBe("Delete");
    expect(mono.ask).not.toHaveBeenCalled();

    act(() => dialogsSettle(false));
    await done;
    expect(mono.remove).not.toHaveBeenCalled();
    expect(options.onRemoveHistorySession).not.toHaveBeenCalled();
  });

  it("removes the conversation and the Mono after confirmation", async () => {
    const hook = renderHook();
    let done!: Promise<void>;
    act(() => {
      done = hook().onDeleteMono("mono-1");
    });
    act(() => dialogsSettle(true));
    await done;

    expect(options.onRemoveHistorySession).toHaveBeenCalledWith(
      "session-1",
      "delete",
      true,
    );
    expect(mono.remove).toHaveBeenCalledWith("mono-1");
  });

  it("uses the app dialog for history deletions", async () => {
    const hook = renderHook();
    let done!: Promise<void>;
    act(() => {
      done = hook().onDeleteHistorySessions(["session-2"]);
    });

    expect(dialogsCurrent()?.title).toBe("Delete conversations");
    expect(mono.ask).not.toHaveBeenCalled();
    act(() => dialogsSettle(true));
    await done;
    expect(options.onRemoveHistorySession).toHaveBeenCalledWith(
      "session-2",
      "delete",
      true,
    );
  });
});
