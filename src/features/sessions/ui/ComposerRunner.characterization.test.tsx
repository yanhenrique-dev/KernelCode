// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ComposerRunner } from "./ComposerRunner";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("finishes the exit animation and reports it once when the turn ends", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.spyOn(performance, "now").mockReturnValue(1000);
  let frame: FrameRequestCallback | null = null;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});

  const box = document.createElement("div");
  box.dataset.composer = "";
  vi.spyOn(box, "getBoundingClientRect").mockReturnValue({
    left: 20,
    right: 320,
    top: 400,
    bottom: 480,
    width: 300,
    height: 80,
  } as DOMRect);
  document.body.append(box);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onExited = vi.fn();
  const render = (busy: boolean) =>
    act(() =>
      root.render(
        createElement(ComposerRunner, {
          boxRef: { current: box },
          cwd: "/work/project",
          busy,
          onExited,
        }),
      ),
    );
  try {
    render(true);
    act(() => frame?.(1016));
    render(false);
    act(() => frame?.(1032));
    expect(onExited).not.toHaveBeenCalled();

    act(() => frame?.(1600));
    expect(onExited).toHaveBeenCalledOnce();

    act(() => frame?.(1700));
    expect(onExited).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    host.remove();
    box.remove();
  }
});
