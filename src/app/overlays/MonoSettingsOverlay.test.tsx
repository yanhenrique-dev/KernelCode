// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MonoSettingsOverlay } from "./MonoSettingsOverlay";

vi.mock("../../features/monos/model/mono", () => ({
  monoLook: (mono: { id: string }) => ({ name: `agent-${mono.id}` }),
  monoState: () => ({ status: "idle" }),
}));

vi.mock("../../features/monos/ui/MonoSettingsDialog", () => ({
  MonoSettingsDialog: (props: {
    monoId: string;
    agent: { name: string };
    onModelChange: (harness: string, model: string) => void;
    onReset: () => void;
    onClose: () => void;
  }) =>
    createElement(
      "div",
      { "data-testid": "mono-settings", "data-mono": props.monoId },
      createElement("span", null, props.agent.name),
      createElement(
        "button",
        {
          type: "button",
          "data-action": "model",
          onClick: () => props.onModelChange("opencode", "next"),
        },
        "model",
      ),
      createElement(
        "button",
        { type: "button", "data-action": "reset", onClick: props.onReset },
        "reset",
      ),
      createElement(
        "button",
        { type: "button", "data-action": "close", onClick: props.onClose },
        "close",
      ),
    ),
}));

type OverlayProps = Parameters<typeof MonoSettingsOverlay>[0];

const mono = { id: "m1" };
const session = {
  id: "s1",
  cwd: "/tmp/project",
  harness: "opencode",
  model: "model",
  modelSettings: {},
  runtimeMode: "default",
  busy: false,
};

function baseProps(overrides: Partial<OverlayProps> = {}): OverlayProps {
  return {
    open: true,
    mono: mono as OverlayProps["mono"],
    session: session as OverlayProps["session"],
    t: ((key: string) => key) as OverlayProps["t"],
    onModelChange: vi.fn(),
    onModelSettingsChange: vi.fn(),
    onRuntimeModeChange: vi.fn(),
    onReset: vi.fn(() => Promise.resolve()),
    onClose: vi.fn(),
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

function render(props: OverlayProps) {
  act(() => root.render(createElement(MonoSettingsOverlay, props)));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  container.remove();
});

describe("MonoSettingsOverlay", () => {
  it("renders nothing while closed", () => {
    render(baseProps({ open: false }));
    expect(container.innerHTML).toBe("");
  });

  it("renders the dialog with the Mono identity while open", () => {
    render(baseProps());
    const dialog = container.querySelector("[data-testid='mono-settings']");
    expect(dialog?.getAttribute("data-mono")).toBe("m1");
    expect(dialog?.textContent).toContain("agent-m1");
  });

  it("routes model, reset and close through the session", () => {
    const props = baseProps();
    render(props);
    const button = (action: string) =>
      container.querySelector<HTMLButtonElement>(`[data-action='${action}']`)!;

    act(() => button("model").click());
    expect(props.onModelChange).toHaveBeenCalledWith("s1", "opencode", "next");

    act(() => button("reset").click());
    expect(props.onReset).toHaveBeenCalledWith("s1");

    act(() => button("close").click());
    expect(props.onClose).toHaveBeenCalledOnce();
  });
});
