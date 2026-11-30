// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChatPage } from "./ChatPage";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("persists the message-outline toggle", async () => {
  await act(async () => {
    root.render(createElement(ChatPage));
  });
  const toggle = container.querySelector<HTMLButtonElement>(
    '[data-setting-id="message-outline"] [role="switch"]',
  )!;
  expect(toggle.getAttribute("aria-checked")).toBe("true");

  await act(async () => toggle.click());
  expect(localStorage.getItem("kernelcode.messageOutline")).toBe("0");
  expect(
    container
      .querySelector('[data-setting-id="message-outline"] [role="switch"]')!
      .getAttribute("aria-checked"),
  ).toBe("false");
});
