// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMonoWorkspaceView } from "./useMonoWorkspaceView";

const mocks = vi.hoisted(() => ({ saveOpenMono: vi.fn() }));

vi.mock("../../features/monos/model/mono", () => ({
  saveOpenMono: mocks.saveOpenMono,
}));

type Api = ReturnType<typeof useMonoWorkspaceView>;

let root: Root;
let container: HTMLDivElement;
let api: Api;

function render() {
  function Probe() {
    api = useMonoWorkspaceView();
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return api;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.saveOpenMono.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useMonoWorkspaceView", () => {
  it("starts with the overview open on the session list", () => {
    const view = render();

    expect(view.monoViewId).toBeNull();
    expect(view.monoOverviewOpen).toBe(true);
    expect(view.monoOverviewTab).toBe("sessions");
    expect(view.shownMonoSessionId).toBeUndefined();
  });

  it("opens a document on the overview's documents tab", () => {
    render();

    act(() => api.onOpenMonoArtifact("mono-session", "doc-1"));

    expect(api.monoOverviewDocument).toBe("doc-1");
    expect(api.monoOverviewTab).toBe("documents");
    expect(api.monoOverviewOpen).toBe(true);
    expect(api.monoShownSession).toBeNull();
  });

  it("shows a turn's activity and clears it when picked again", () => {
    render();
    const blocks = [{ id: "b1", role: "assistant" as const, text: "hi" }];

    act(() => api.onShowMonoActivity("s1", "turn-1", blocks));
    expect(api.monoActivity).toEqual({
      sessionId: "s1",
      turnId: "turn-1",
      blocks,
    });
    expect(api.monoOverviewTab).toBe("activity");

    act(() => api.onShowMonoActivity("s1", "turn-1", blocks));
    expect(api.monoActivity).toBeNull();
  });

  it("keeps a different turn selected", () => {
    render();
    const blocks = [{ id: "b1", role: "assistant" as const, text: "hi" }];

    act(() => api.onShowMonoActivity("s1", "turn-1", blocks));
    act(() => api.onShowMonoActivity("s1", "turn-2", blocks));

    expect(api.monoActivity?.turnId).toBe("turn-2");
  });

  it("closes the Mono view and forgets the selected activity", () => {
    render();
    act(() => api.setMonoViewId("s1"));

    act(() => api.closeMonoView());

    expect(api.monoViewId).toBeNull();
    expect(api.monoActivity).toBeNull();
    expect(mocks.saveOpenMono).toHaveBeenCalledWith(undefined);
  });

  it("tracks the view id through its ref without a re-render", () => {
    render();

    act(() => api.setMonoViewId("s1"));

    expect(api.monoViewIdRef.current).toBe("s1");
  });

  it("exposes the shown session only while the overview is open", () => {
    render();
    act(() => {
      api.setMonoViewId("mono");
      api.setMonoShownSession("child");
    });

    expect(api.shownMonoSessionId).toBe("child");
    expect(api.shownMonoSessionIdRef.current).toBe("child");

    act(() => api.setMonoOverviewOpen(false));

    expect(api.shownMonoSessionId).toBeUndefined();
    expect(api.shownMonoSessionIdRef.current).toBeUndefined();
  });

  it("forgets the shown session and document when the overview hides", () => {
    render();
    act(() => {
      api.setMonoViewId("mono");
      api.setMonoShownSession("child");
      api.setMonoOverviewDocument("doc-1");
    });

    act(() => api.setMonoOverviewOpen(false));

    expect(api.monoShownSession).toBeNull();
    expect(api.monoOverviewDocument).toBeNull();
  });

  it("closes the settings dialog through its setter", () => {
    render();
    act(() => api.setMonoSettingsFor("mono"));

    expect(api.monoSettingsFor).toBe("mono");

    act(() => api.setMonoSettingsFor(null));

    expect(api.monoSettingsFor).toBeNull();
  });
});
