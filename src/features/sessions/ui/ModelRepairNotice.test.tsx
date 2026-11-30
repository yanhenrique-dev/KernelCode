// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarnessModelOverlays, setHarnessModels } from "../model/models";
import { ModelRepairNotice } from "./ModelRepairNotice";

let root: Root;
let container: HTMLDivElement;

function mount(model: string) {
  act(() =>
    root.render(
      <ModelRepairNotice
        harness="opencode"
        model={model}
        onUseModel={vi.fn()}
      />,
    ),
  );
}

function liveCatalog(id = "opencode:live") {
  act(() =>
    setHarnessModels(
      "opencode",
      [{ id, harness: "opencode", name: "Live model" }],
      id,
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  resetHarnessModelOverlays();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetHarnessModelOverlays();
  vi.unstubAllGlobals();
});

describe("ModelRepairNotice", () => {
  it("waits for a live catalog before calling a model repaired", () => {
    mount("opencode:missing");
    expect(container.querySelector("[data-model-repair]")).toBeNull();

    liveCatalog();

    expect(container.querySelector("[data-model-repair]")).not.toBeNull();
  });

  it("stays hidden when the saved model is in the live catalog", () => {
    liveCatalog();
    mount("opencode:live");
    expect(container.querySelector("[data-model-repair]")).toBeNull();
  });
});
