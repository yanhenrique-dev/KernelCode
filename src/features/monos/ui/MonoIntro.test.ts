// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MonoIntroCard } from "./MonoIntro";

let root: Root;
let container: HTMLElement;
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
});

function button(label: string) {
  return [...document.body.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes(label),
  )!;
}

it("keeps the invitation to one compact row", () => {
  const onCreate = vi.fn();
  const onHide = vi.fn();
  act(() =>
    root.render(
      createElement(MonoIntroCard, {
        onCreate,
        onHide,
      }),
    ),
  );

  expect(document.body.textContent).toContain("Monos");
  expect(
    document.body.querySelector("[data-mono-intro-stage]"),
  ).toBeNull();

  act(() => button("Create mono").click());
  expect(onCreate).toHaveBeenCalledOnce();
  act(() => button("Hide").click());
  expect(onHide).toHaveBeenCalledOnce();
});
