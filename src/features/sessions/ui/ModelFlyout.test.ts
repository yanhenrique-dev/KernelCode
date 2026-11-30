// @vitest-environment happy-dom
import { act, createElement, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import type { AgentModel } from "../model/models";
import type { ModelSection } from "./modelSections";
import { ModelFlyout } from "./ModelFlyout";

vi.mock("./modelSource", () => ({
  useModelSource: () => ({
    available: () => true,
    find: () => undefined,
  }),
}));

const catalogSnapshot = { state: "ready" };

vi.mock("../model/catalog", () => ({
  catalogDefaultId: () => undefined,
  catalogEntry: () => ({ models: null, source: null, state: "idle", at: 0 }),
  catalogFailureLabel: () => "catalog unavailable",
  catalogModels: () => null,
  catalogStatus: () => catalogSnapshot,
  getCatalogVersion: () => catalogSnapshot,
  resetCatalog: () => {},
  setCatalog: () => {},
  subscribeCatalog: () => () => {},
}));

vi.mock("../../../integrations/harness/core/availability", () => ({
  harnessUnavailableHint: () => "",
}));

vi.mock("../../../integrations/harness/core/registry", () => ({
  refreshHarnessCatalogs: vi.fn(async () => {}),
}));

vi.mock("./ModelList", () => ({
  ModelSectionList: ({
    sections,
    onPick,
  }: {
    sections: ModelSection[];
    onPick: (model: AgentModel) => void;
  }) =>
    createElement(
      "div",
      null,
      sections.flatMap((section) =>
        section.models.map((model) =>
          createElement(
            "button",
            {
              key: model.id,
              type: "button",
              role: "option",
              onClick: () => onPick(model),
            },
            model.name,
          ),
        ),
      ),
    ),
}));

const alpha: AgentModel = { id: "opencode:alpha", harness: "opencode", name: "Alpha" };
const beta: AgentModel = { id: "opencode:beta", harness: "opencode", name: "Beta" };
const all = [alpha, beta];

let container: HTMLDivElement;
let root: Root;
let anchor: HTMLButtonElement;

function render(query: string, sections: ModelSection[], onPick: (model: AgentModel) => void) {
  act(() =>
    root.render(
      createElement(ModelFlyout, {
        anchor,
        harness: "opencode",
        sections,
        expandedRows: sections.flatMap((section) => section.models),
        isExpanded: () => true,
        currentId: alpha.id,
        active: 0,
        query,
        favorites: [],
        values: {},
        searchRef: createRef<HTMLInputElement>(),
        onQuery: () => {},
        onToggleSection: () => {},
        activeRef: createRef<HTMLButtonElement>(),
        onMoveCursor: () => {},
        onPick,
        onToggleFavorite: () => {},
        allExpanded: true,
        onToggleAll: () => {},
      }),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  anchor = document.createElement("button");
  document.body.append(anchor);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  anchor.remove();
  vi.unstubAllGlobals();
});

it("renders the sections it receives", () => {
  const sections: ModelSection[] = [
    { id: "opencode", label: "OpenCode", models: [alpha, beta] },
  ];
  render("", sections, vi.fn());
  const options = Array.from(document.querySelectorAll('[role="option"]'));
  expect(options.map((option) => option.textContent)).toEqual(["Alpha", "Beta"]);
});

it("calls onPick with the chosen model", () => {
  const onPick = vi.fn();
  const sections: ModelSection[] = [
    { id: "opencode", label: "OpenCode", models: all },
  ];
  render("", sections, onPick);
  const betaOption = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[role="option"]'),
  ).find((option) => option.textContent === "Beta")!;
  act(() => betaOption.click());
  expect(onPick).toHaveBeenCalledWith(beta);
});
