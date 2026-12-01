// @vitest-environment happy-dom
import { createRef } from "react";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import { t } from "../../../shared/lib/locale";
import { SkillsPageCatalog } from "./SkillsPageCatalog";
import type { SkillsPageActions } from "./SkillsPageActions";

const skills: DiscoveredSkill[] = [
  {
    id: "alpha",
    name: "Alpha guide",
    description: "First instructions",
    path: "/repo/.agents/skills/alpha/SKILL.md",
    scope: "project",
    source: "agents",
  },
  {
    id: "beta",
    name: "Beta notes",
    description: "Claude metadata",
    path: "/home/me/.claude/skills/beta/SKILL.md",
    scope: "user",
    source: "claude",
  },
  {
    id: "gamma",
    name: "Gamma tips",
    description: "Third instructions",
    path: "/repo/.opencode/skills/gamma/SKILL.md",
    scope: "project",
    source: "opencode",
  },
];

function actions(overrides: Partial<SkillsPageActions> = {}): SkillsPageActions {
  return {
    actionError: null,
    adding: false,
    busy: false,
    createError: null,
    onToggle: vi.fn(),
    onReveal: vi.fn(),
    onCopyPath: vi.fn(),
    onCreate: vi.fn(),
    toggleAdding: vi.fn(),
    cancelAdding: vi.fn(),
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem("kernelcode.locale", "en");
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

async function render(
  list: DiscoveredSkill[],
  pageActions: SkillsPageActions = actions(),
) {
  await act(async () =>
    root.render(
      createElement(SkillsPageCatalog, {
        cwd: "/repo",
        skills: list,
        error: null,
        disabledPaths: [],
        filterInput: createRef<HTMLInputElement>(),
        previewId: "preview",
        previewOpen: false,
        onRefresh: vi.fn(),
        onPreview: vi.fn(),
        registerPreviewButton: () => () => {},
        actions: pageActions,
      }),
    ),
  );
}

function filter(value: string) {
  const input = container.querySelector<HTMLInputElement>(
    '[aria-label="Filter skills"]',
  )!;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function rowNames(): string[] {
  return [...container.querySelectorAll('[role="listitem"]')].map(
    (row) => row.querySelector("button")?.textContent ?? "",
  );
}

describe("SkillsPageCatalog", () => {
  it.each([
    ["alpha", ["Alpha guide"]],
    ["claude", ["Beta notes"]],
    ["opencode", ["Gamma tips"]],
    ["/repo/.opencode", ["Gamma tips"]],
  ])("filters by %s across the row fields", async (query, expected) => {
    await render(skills);
    filter(query);
    expect(rowNames()).toEqual(expected);
  });

  it("distinguishes a new catalog from a filter with no matches", async () => {
    await render([]);
    expect(container.textContent).toContain(t("en", "settings.skills.empty_new"));

    await render(skills);
    filter("missing");
    expect(container.textContent).toContain(
      t("en", "settings.skills.hub.local.empty_nomatch"),
    );
    expect(rowNames()).toEqual([]);
  });
});
