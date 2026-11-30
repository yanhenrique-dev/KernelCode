// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useAppViewNavigation,
  type AppViewNavigationDeps,
  type AppViewNavigationSetters,
  type AppViewNavigationState,
} from "./useAppViewNavigation";

function makeDeps(overrides: Partial<AppViewNavigationState> = {}) {
  const state: AppViewNavigationState = {
    searchViewOpen: false,
    inboxViewOpen: false,
    notesViewOpen: false,
    automationsViewOpen: false,
    settingsOpen: false,
    searchViewFocusToken: 0,
    openAppViews: [],
    ...overrides,
  };
  const setters = {
    setSearchViewOpen: vi.fn(),
    setInboxViewOpen: vi.fn(),
    setNotesViewOpen: vi.fn(),
    setAutomationsViewOpen: vi.fn(),
    setSettingsOpen: vi.fn(),
    setSearchViewFocusToken: vi.fn(),
    setOpenAppViews: vi.fn(),
    setSettingsSection: vi.fn(),
    setSettingsAnchor: vi.fn(),
    setNotificationProjectPath: vi.fn(),
    setNotificationSettingsRequest: vi.fn(),
  } satisfies AppViewNavigationSetters;
  const deps: AppViewNavigationDeps = {
    state,
    setters,
    workspaceNavigation: { cancel: vi.fn() },
    closeMonoView: vi.fn(),
    closeFilePicker: vi.fn(),
  };
  return { deps, state, setters };
}

let root: Root;
let container: HTMLDivElement;
let api: ReturnType<typeof useAppViewNavigation>;

function mount(deps: AppViewNavigationDeps) {
  function Probe() {
    api = useAppViewNavigation(deps);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return {
    get api() {
      return api;
    },
    rerender(next: AppViewNavigationDeps) {
      deps = next;
      act(() => root.render(createElement(Probe)));
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useAppViewNavigation", () => {
  it("opens Search and closes every other surface", () => {
    const { deps, setters } = makeDeps({ inboxViewOpen: true });
    mount(deps);

    act(() => api.onOpenSearch());

    expect(deps.workspaceNavigation.cancel).toHaveBeenCalledOnce();
    expect(deps.closeMonoView).toHaveBeenCalledOnce();
    expect(deps.closeFilePicker).toHaveBeenCalledOnce();
    expect(setters.setSearchViewOpen).toHaveBeenCalledWith(true);
    expect(setters.setSearchViewFocusToken).toHaveBeenCalledOnce();
    expect(setters.setInboxViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setAutomationsViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setSettingsOpen).toHaveBeenCalledWith(false);
    expect(setters.setOpenAppViews).toHaveBeenCalledOnce();
  });

  it("opens Inbox, Notes and Automations", () => {
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => api.onOpenInbox());
    expect(setters.setInboxViewOpen).toHaveBeenCalledWith(true);

    act(() => api.onOpenNotes());
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(true);

    act(() => api.onOpenAutomations());
    expect(setters.setAutomationsViewOpen).toHaveBeenCalledWith(true);
  });

  it("does not open Notes when the feature is disabled", () => {
    localStorage.setItem("kernelcode.notesEnabled", "0");
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => api.onOpenNotes());

    expect(deps.workspaceNavigation.cancel).toHaveBeenCalledOnce();
    expect(setters.setNotesViewOpen).not.toHaveBeenCalled();
  });

  it("closes each surface independently", () => {
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => {
      api.onLeaveSearch();
      api.onLeaveInbox();
      api.onLeaveNotes();
      api.onLeaveAutomations();
    });

    expect(setters.setSearchViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setInboxViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setAutomationsViewOpen).toHaveBeenCalledWith(false);
  });

  it("closes data surfaces without touching Settings", () => {
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => api.closeDataViews());

    expect(setters.setSearchViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setInboxViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setAutomationsViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setSettingsOpen).not.toHaveBeenCalled();
  });

  it("closes every surface including Settings", () => {
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => api.closeAllViews());

    expect(setters.setSearchViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setInboxViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setAutomationsViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setSettingsOpen).toHaveBeenCalledWith(false);
  });

  it("remembers the views to restore around Settings", () => {
    const { deps, setters } = makeDeps({
      searchViewOpen: true,
      notesViewOpen: true,
      settingsOpen: false,
    });
    mount(deps);

    act(() => api.openSettings("providers", "provider-binary"));

    expect(setters.setSearchViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setSettingsSection).toHaveBeenCalledWith("providers");
    expect(setters.setSettingsAnchor).toHaveBeenCalledWith("provider-binary");
    expect(setters.setNotificationProjectPath).toHaveBeenCalledWith(null);
    expect(setters.setSettingsOpen).toHaveBeenCalledWith(true);

    act(() => api.onCloseSettings());

    expect(setters.setSearchViewOpen).toHaveBeenLastCalledWith(true);
    expect(setters.setNotesViewOpen).toHaveBeenLastCalledWith(true);
    expect(setters.setInboxViewOpen).toHaveBeenLastCalledWith(false);
    expect(setters.setAutomationsViewOpen).toHaveBeenLastCalledWith(false);
    expect(setters.setSettingsOpen).toHaveBeenLastCalledWith(false);
  });

  it("opens provider and notification settings", () => {
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => api.onOpenProviderSettings());
    expect(setters.setSettingsSection).toHaveBeenCalledWith("providers");

    act(() => api.onOpenNotificationSettings("/project"));
    expect(setters.setSettingsSection).toHaveBeenLastCalledWith("inbox");
    expect(setters.setSettingsAnchor).toHaveBeenLastCalledWith(
      "project-notifications",
    );
    expect(setters.setNotificationProjectPath).toHaveBeenLastCalledWith(
      "/project",
    );
    expect(setters.setNotificationSettingsRequest).toHaveBeenCalledOnce();
  });

  it("selects Settings sections and removes closed app views", () => {
    const { deps, setters } = makeDeps({ openAppViews: ["search", "notes"] });
    mount(deps);

    act(() => api.onSelectSettingsSection("worktrees"));
    expect(setters.setSettingsSection).toHaveBeenCalledWith("worktrees");

    act(() => api.removeAppView("notes"));
    expect(setters.setOpenAppViews).toHaveBeenCalledOnce();
    expect(setters.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(setters.setSearchViewOpen).not.toHaveBeenCalled();
  });

  it("opens Settings from the connections and MCP events", () => {
    const { deps, setters } = makeDeps();
    mount(deps);

    act(() => {
      window.dispatchEvent(new Event("kernelcode:open-connections"));
      window.dispatchEvent(new Event("kernelcode:open-mcp-settings"));
    });

    expect(setters.setSettingsSection).toHaveBeenCalledWith("connections");
    expect(setters.setSettingsSection).toHaveBeenCalledWith("mcp");
    expect(setters.setSettingsOpen).toHaveBeenCalledTimes(2);
  });
});
