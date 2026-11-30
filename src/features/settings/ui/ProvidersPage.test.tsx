// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProvidersPage } from "./ProvidersPage";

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

it("renders the single runtime without a default-agent choice", async () => {
  await act(async () => {
    root.render(createElement(ProvidersPage));
  });
  expect(container.textContent).toContain("OpenCode");
  expect(container.querySelector('[data-setting-id="provider-default"]')).toBeNull();
});
