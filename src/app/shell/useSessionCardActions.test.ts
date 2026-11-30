// @vitest-environment happy-dom
import { act, createElement, type MouseEvent as ReactMouseEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LinkedWorkItem } from "../../features/sessions/model/session";
import type { SessionListDropTarget } from "../../features/sessions/model/sessionFolders";
import { useSessionCardActions } from "./useSessionCardActions";

type Api = ReturnType<typeof useSessionCardActions>;
type Options = Parameters<typeof useSessionCardActions>[0];

let root: Root;
let container: HTMLDivElement;

function makeOptions(overrides: Partial<Options> = {}) {
  return {
    onSessionCardSelect: vi.fn(),
    onOpenInboxItem: vi.fn(),
    onPrefetchSession: vi.fn(),
    onPlaceSessionOnPane: vi.fn(),
    onSessionListDrop: vi.fn(),
    onSessionContextMenu: vi.fn(),
    onArchiveSession: vi.fn(),
    setRenamingSessionId: vi.fn(),
    onDeleteSession: vi.fn(),
    ...overrides,
  } satisfies Options;
}

function mount(options: Options) {
  let api!: Api;
  function Probe({ value }: { value: Options }) {
    api = useSessionCardActions(value);
    return null;
  }
  act(() => root.render(createElement(Probe, { value: options })));
  return {
    get: () => api,
    update: (next: Options) =>
      act(() => root.render(createElement(Probe, { value: next }))),
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useSessionCardActions", () => {
  it("keeps the actions object stable across renders", () => {
    const options = makeOptions();
    const { get, update } = mount(options);
    const first = get();
    update(makeOptions());
    expect(get()).toBe(first);
  });

  it("calls the latest select handler", () => {
    const first = makeOptions();
    const { get, update } = mount(first);
    const next = makeOptions();
    update(next);
    get().select("session-1", { shiftKey: true, ctrlKey: false, metaKey: false });
    expect(first.onSessionCardSelect).not.toHaveBeenCalled();
    expect(next.onSessionCardSelect).toHaveBeenCalledWith("session-1", {
      shiftKey: true,
      ctrlKey: false,
      metaKey: false,
    });
  });

  it("passes card payloads through and skips missing handlers", () => {
    const options = makeOptions({
      onOpenInboxItem: undefined,
      onPrefetchSession: undefined,
      onPlaceSessionOnPane: undefined,
      onArchiveSession: undefined,
      onDeleteSession: undefined,
    });
    const { get } = mount(options);
    const item = { id: "work-1" } as unknown as LinkedWorkItem;
    const target = { kind: "session", id: "session-2" } as SessionListDropTarget;
    expect(() => get().openWorkItem(item, "session-1")).not.toThrow();
    expect(() => get().prefetch("session-1")).not.toThrow();
    expect(() => get().archive("session-1", true)).not.toThrow();
    expect(() => get().delete("session-1")).not.toThrow();
    get().listDrop("dragged", target);
    expect(options.onSessionListDrop).toHaveBeenCalledWith("dragged", target);
    get().rename("session-1");
    expect(options.setRenamingSessionId).toHaveBeenCalledWith("session-1");
  });

  it("forwards the context menu event", () => {
    const options = makeOptions();
    const { get } = mount(options);
    const event = { clientX: 10 } as ReactMouseEvent<HTMLDivElement>;
    get().contextMenu("session-1", event);
    expect(options.onSessionContextMenu).toHaveBeenCalledWith(
      "session-1",
      event,
    );
  });
});
