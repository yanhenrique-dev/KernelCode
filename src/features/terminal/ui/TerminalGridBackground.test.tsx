// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const scene = vi.hoisted(() => ({
  arcade: {
    setMode: vi.fn(),
    takeControl: vi.fn(),
    releaseControl: vi.fn(),
    steer: vi.fn(),
    lives: vi.fn(() => 3),
  },
  create: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("./terminalGridScene", () => ({
  createGridScene: (options: unknown) => {
    scene.create(options);
    return {
      board: () => ({ arcade: scene.arcade }),
      dispose: scene.dispose,
    };
  },
}));

import { TerminalGridBackground } from "./TerminalGridBackground";

let root: Root;
let container: HTMLDivElement;
let mounted = true;

function button(label: string) {
  return [...container.querySelectorAll("button")].find((element) =>
    element.textContent?.includes(label),
  ) as HTMLButtonElement;
}

function rootElement() {
  return container.firstElementChild as HTMLElement;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  scene.create.mockClear();
  scene.dispose.mockClear();
  for (const mock of Object.values(scene.arcade)) mock.mockClear();
  scene.arcade.lives.mockReturnValue(3);
  mounted = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<TerminalGridBackground />));
});

afterEach(() => {
  if (mounted) act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("TerminalGridBackground", () => {
  it("mounts one canvas per game and the idle affordance", () => {
    expect(rootElement().className).toBe(
      "group pointer-events-auto absolute inset-x-0 top-0 z-0 h-48",
    );
    expect(rootElement().getAttribute("tabindex")).toBe("-1");
    expect(rootElement().getAttribute("aria-label")).toBeNull();
    expect(container.querySelectorAll("canvas")).toHaveLength(2);
    expect(
      container.querySelector("canvas")?.getAttribute("aria-hidden"),
    ).toBe("true");
    expect(button("take control").textContent).toContain("pac-man");
    expect(
      container.querySelectorAll('button[aria-label="pac-man"]'),
    ).toHaveLength(1);
    expect(
      container.querySelectorAll('button[aria-label="snake"]'),
    ).toHaveLength(1);
    expect(scene.create).toHaveBeenCalledTimes(1);
  });

  it("takes control, switches difficulty, steers, and releases", () => {
    act(() => button("take control").click());

    expect(scene.arcade.setMode).toHaveBeenCalledWith("mid");
    expect(scene.arcade.takeControl).toHaveBeenCalledTimes(1);
    expect(rootElement().className).toBe(
      "absolute inset-0 z-20 overflow-hidden bg-background-base outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent",
    );
    expect(rootElement().getAttribute("aria-label")).toBe(
      "Pac-man. Arrow keys or WASD to move. Escape to release.",
    );
    expect(container.textContent).toContain("score 0");
    expect(container.textContent).toContain("•••");

    act(() => button("hard").click());

    expect(scene.arcade.setMode).toHaveBeenLastCalledWith("hard");
    expect(button("hard").getAttribute("aria-pressed")).toBe("true");

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    });
    expect(scene.arcade.steer).toHaveBeenCalledWith(-1, 0);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(scene.arcade.releaseControl).toHaveBeenCalledTimes(1);
    expect(rootElement().className).toContain("group");
  });

  it("slides to another game from the pager", () => {
    act(() =>
      (
        container.querySelector(
          'button[aria-label="snake"]',
        ) as HTMLButtonElement
      ).click(),
    );

    const track = rootElement().firstElementChild
      ?.firstElementChild as HTMLElement;
    expect(track.style.transform).toBe("translateX(-100%)");
    expect(button("take control").textContent).toContain("snake");
  });

  it("disposes the scene on unmount", () => {
    mounted = false;
    act(() => root.unmount());

    expect(scene.dispose).toHaveBeenCalledTimes(1);
  });
});
