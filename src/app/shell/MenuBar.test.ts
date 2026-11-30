// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MenuBar } from "./MenuBar";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

let container: HTMLDivElement;
let root: Root;

const noop = () => {};

const button = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent === label,
  );

const menuItem = (label: string) =>
  [...document.querySelectorAll('button[role="menuitem"]')].find((element) =>
    element.textContent?.includes(label),
  );

/** The bar only shows after a standalone Alt tap. */
async function openBar() {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt" }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem("kernelcode.locale", "en");
  invoke.mockReset().mockResolvedValue(undefined);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function render(onToggleFullscreen: () => void) {
  await act(async () =>
    root.render(
      createElement(MenuBar, {
        onNew: noop,
        onToggleSidebar: noop,
        onToggleSessionSidebar: noop,
        onToggleFullscreen,
      }),
    ),
  );
}

it("toggles fullscreen from the View menu", async () => {
  const onToggleFullscreen = vi.fn();
  await render(onToggleFullscreen);
  await openBar();

  await act(async () => button("View")?.click());
  const item = menuItem("Toggle Fullscreen");
  expect(item).toBeDefined();
  expect(item?.textContent).toContain("F11");

  await act(async () => (item as HTMLButtonElement).click());
  expect(onToggleFullscreen).toHaveBeenCalledTimes(1);
});

it("translates the menu entry", async () => {
  localStorage.setItem("kernelcode.locale", "pt-BR");
  await render(noop);
  await openBar();

  await act(async () => button("Exibir")?.click());
  const item = menuItem("Alternar tela cheia");
  expect(item?.textContent).toContain("F11");
});
