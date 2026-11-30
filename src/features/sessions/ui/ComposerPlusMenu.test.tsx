// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveLocale } from "../../../shared/lib/locale";
import { ComposerPlusMenu } from "./ComposerPlusMenu";

let container: HTMLDivElement;
let root: Root;
let anchor: HTMLDivElement;

const baseProps = {
  anchor: { current: null as HTMLDivElement | null },
  open: true,
  onDismiss: vi.fn(),
  attachmentsSupported: true,
  remote: false,
  harness: "opencode" as const,
  planActive: false,
  goalActive: false,
  operatorActive: false,
  orchestrationActive: false,
  draftActive: false,
  hasGoalSkill: true,
  hideTopBar: false,
  showDraft: true,
  onUpload: vi.fn(),
  onTogglePlan: vi.fn(),
  onToggleGoal: vi.fn(),
  onToggleOperator: vi.fn(),
  onToggleOrchestrator: vi.fn(),
  onToggleDraft: vi.fn(),
};

function render(maxHeight: number) {
  act(() =>
    root.render(
      createElement(ComposerPlusMenu, { ...baseProps, maxHeight }),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveLocale("en");
  container = document.createElement("div");
  document.body.append(container);
  anchor = document.createElement("div");
  Object.defineProperty(anchor, "getBoundingClientRect", {
    value: () => ({
      left: 100,
      right: 140,
      top: 400,
      bottom: 430,
      width: 40,
      height: 30,
    }),
  });
  document.body.append(anchor);
  baseProps.anchor.current = anchor;
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  anchor.remove();
  vi.unstubAllGlobals();
});

it("shows the scroll pill and reaches the last item when space is short", () => {
  render(120);

  const scroller = document.querySelector<HTMLDivElement>(
    '[data-composer-plus] .scrollbar-none',
  )!;
  Object.defineProperty(scroller, "clientHeight", {
    configurable: true,
    value: 100,
  });
  Object.defineProperty(scroller, "scrollHeight", {
    configurable: true,
    value: 400,
  });
  Object.defineProperty(scroller, "scrollTop", {
    configurable: true,
    writable: true,
    value: 0,
  });
  act(() => window.dispatchEvent(new Event("resize")));

  const pill = document.querySelector('[data-scroll-pill]');
  expect(pill).not.toBeNull();
  scroller.scrollTop = scroller.scrollHeight;
  act(() => scroller.dispatchEvent(new Event("scroll")));

  const draft = Array.from(
    document.querySelectorAll<HTMLButtonElement>("button"),
  ).find((button) => button.textContent?.includes("Draft"));
  expect(draft).toBeDefined();
});

it("hides the scroll pill when every item fits", () => {
  render(600);

  expect(document.querySelector('[data-scroll-pill]')).toBeNull();
});
