// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOD, SHIFT } from "../../platform/tauri/platform";
import { t as translate, type LocaleKey } from "../../shared/lib/locale";
import { TitleBar } from "./TitleBar";
import type { Tab } from "../../features/workspace/model/titleTab";

vi.mock("../../platform/tauri/WindowControls", () => ({
  WindowControls: () => <span data-window-controls />,
}));

const t = (key: LocaleKey, vars?: Record<string, string | number>) =>
  translate("en", key, vars);

let container: HTMLDivElement;
let root: Root;

function tab(id: string): Tab {
  return {
    id,
    project: "project",
    title: id,
    more: [],
    sessionCount: 1,
    harnesses: [],
    busyHarnesses: [],
    files: [],
  };
}

function render(overrides: Partial<Parameters<typeof TitleBar>[0]> = {}) {
  const props: Parameters<typeof TitleBar>[0] = {
    tabs: [tab("first"), tab("second")],
    activeId: "first",
    cwd: "/project",
    onToggleSidebar: vi.fn(),
    onSelect: vi.fn(),
    onClose: vi.fn(),
    onCloseMany: vi.fn(),
    onReorder: vi.fn(),
    ...overrides,
  };
  act(() => root.render(createElement(TitleBar, props)));
  return props;
}

function labels(selector = "button[aria-label]"): string[] {
  return labelsIn(container, selector);
}

function labelsIn(
  scope: ParentNode,
  selector = "button[aria-label]",
): string[] {
  return Array.from(
    scope.querySelectorAll<HTMLButtonElement>(selector),
    (button) => button.getAttribute("aria-label") ?? "",
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("title bar lead", () => {
  it("keeps the rail toggle, rail peek and visit arrows in the inset nav", () => {
    const onToggleSessionSidebar = vi.fn();
    render({
      inset: true,
      cwd: "",
      onToggleSessionSidebar,
      canGoBack: true,
      canGoForward: false,
      onGoBack: vi.fn(),
      onGoForward: vi.fn(),
    });

    const nav = container.querySelector("[data-inset-title-nav]");
    expect(nav).not.toBeNull();
    expect(nav!.querySelector("[data-sidebar-peek-trigger]")).not.toBeNull();

    const toggle = nav!.querySelector<HTMLButtonElement>(
      `button[aria-label="${t("shell.titlebar.toggle_sidebar_keys", { keys: `${MOD}B` })}"]`,
    );
    expect(toggle).not.toBeNull();
    act(() => toggle!.click());
    expect(onToggleSessionSidebar).toHaveBeenCalledOnce();

    const back = nav!.querySelector<HTMLButtonElement>(
      `button[aria-label="${t("shell.titlebar.back_keys", { keys: `${MOD}[` })}"]`,
    );
    const forward = nav!.querySelector<HTMLButtonElement>(
      `button[aria-label="${t("shell.titlebar.forward_keys", { keys: `${MOD}]` })}"]`,
    );
    expect(back?.getAttribute("aria-disabled")).toBe("false");
    expect(forward?.getAttribute("aria-disabled")).toBe("true");
  });

  it("takes over the rail toggle and project picker when projectless", () => {
    const onToggleSidebar = vi.fn();
    render({
      cwd: "",
      projectRailOpen: false,
      onToggleSidebar,
      onSelectProject: vi.fn(),
    });

    const toggle = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${t("shell.titlebar.toggle_sidebar_keys", { keys: `${MOD}B` })}"]`,
    );
    expect(toggle).not.toBeNull();
    act(() => toggle!.click());
    expect(onToggleSidebar).toHaveBeenCalledOnce();
    expect(container.textContent).toContain(t("shell.title.no_project"));
  });

  it("offers the session sidebar toggle when that sidebar is closed", () => {
    render({ sessionSidebarOpen: false, onToggleSessionSidebar: vi.fn() });
    expect(
      labels().includes(
        t("shell.titlebar.toggle_session_sidebar_keys", {
          keys: `${MOD}${SHIFT}B`,
        }),
      ),
    ).toBe(true);
  });

  it("hides the session sidebar toggle while that sidebar is open", () => {
    render({ sessionSidebarOpen: true, onToggleSessionSidebar: vi.fn() });
    expect(
      labels().includes(
        t("shell.titlebar.toggle_session_sidebar_keys", {
          keys: `${MOD}${SHIFT}B`,
        }),
      ),
    ).toBe(false);
  });
});

describe("title bar trailing controls", () => {
  it("keeps Go to File before New Session and Window Controls", () => {
    render({
      projectRailOpen: false,
      sessionSidebarOpen: false,
      onGoToFile: vi.fn(),
      onNewSession: vi.fn(),
    });

    const trailing = container.querySelector(
      "[data-window-controls]",
    )!.parentElement!;
    expect(labelsIn(trailing)).toEqual([
      t("shell.title.go_to_file") + ` (${MOD}P)`,
      t("shell.title.new_session") + ` (${MOD}T)`,
    ]);
    expect(
      trailing.lastElementChild?.hasAttribute("data-window-controls"),
    ).toBe(true);
  });

  it("puts projectless actions before the window controls", () => {
    render({
      cwd: "",
      projectRailOpen: false,
      onOpenInbox: vi.fn(),
      onOpenNotes: vi.fn(),
      onOpenSettings: vi.fn(),
    });

    const trailing = container.querySelector(
      "[data-window-controls]",
    )!.parentElement!;
    expect(labelsIn(trailing)).toEqual([
      t("shell.title.inbox"),
      t("shell.title.notes"),
      t("project.rail.settings_keys", { keys: `${MOD},` }),
    ]);
    expect(
      trailing.lastElementChild?.hasAttribute("data-window-controls"),
    ).toBe(true);
  });

  it("keeps the Mono overview and settings before the window controls", () => {
    render({
      mono: {
        look: { name: "Mono", mascot: "invader", color: "green", projects: [] },
        state: { status: "working" },
      },
      onToggleMonoOverview: vi.fn(),
      onOpenMonoSettings: vi.fn(),
    });

    const trailing = container.querySelector(
      "[data-window-controls]",
    )!.parentElement!;
    expect(trailing.querySelector("button")?.textContent?.trim()).toBe(
      t("shell.title.overview"),
    );
    expect(labelsIn(trailing)).toEqual([
      t("shell.title.mono_settings", { name: "Mono" }),
    ]);
    expect(
      trailing.lastElementChild?.hasAttribute("data-window-controls"),
    ).toBe(true);
    expect(container.querySelector("[data-mono-title]")?.textContent).toContain(
      "Mono",
    );
  });

  it("keeps the inset right-panel toggle first and disables it for app views", () => {
    const onToggleRightPanel = vi.fn();
    render({
      inset: true,
      onToggleRightPanel,
      rightPanelOpen: true,
      rightPanelUnavailable: true,
    });

    const trailing = container.querySelector(
      "[data-window-controls]",
    )!.parentElement!;
    const first = trailing.firstElementChild!.querySelector("button")!;
    expect(first.getAttribute("aria-label")).toBe(
      t("shell.titlebar.toggle_right_sidebar_keys", {
        keys: `${MOD}${SHIFT}B`,
      }),
    );
    expect(first.getAttribute("aria-disabled")).toBe("true");
    act(() => first.click());
    expect(onToggleRightPanel).not.toHaveBeenCalled();
  });

  it("hides the window controls in fullscreen", () => {
    render({ hideWindowControls: true });
    expect(container.querySelector("[data-window-controls]")).toBeNull();
  });
});

describe("title tab strip overflow", () => {
  function stripWithGeometry(scrollLeft = 0) {
    const strip = container.querySelector<HTMLElement>(
      "[data-title-tab-strip]",
    )!;
    let left = scrollLeft;
    Object.defineProperty(strip, "clientWidth", {
      configurable: true,
      value: 200,
    });
    Object.defineProperty(strip, "scrollWidth", {
      configurable: true,
      value: 600,
    });
    Object.defineProperty(strip, "scrollLeft", {
      configurable: true,
      get: () => left,
      set: (value: number) => {
        left = value;
      },
    });
    strip.scrollBy = vi.fn();
    act(() => strip.dispatchEvent(new Event("scroll")));
    return strip;
  }

  it("shows the chevrons that match the strip edges", () => {
    render();
    const strip = stripWithGeometry();

    expect(
      container.querySelector(
        `button[aria-label="${t("shell.title.scroll_tabs_left")}"]`,
      ),
    ).toBeNull();
    expect(
      container.querySelector(
        `button[aria-label="${t("shell.title.scroll_tabs_right")}"]`,
      ),
    ).not.toBeNull();

    act(() => {
      strip.scrollLeft = 400;
      strip.dispatchEvent(new Event("scroll"));
    });
    expect(
      container.querySelector(
        `button[aria-label="${t("shell.title.scroll_tabs_left")}"]`,
      ),
    ).not.toBeNull();
    expect(
      container.querySelector(
        `button[aria-label="${t("shell.title.scroll_tabs_right")}"]`,
      ),
    ).toBeNull();
  });

  it("scrolls the strip by most of a viewport from a chevron", () => {
    render();
    const strip = stripWithGeometry();
    const right = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${t("shell.title.scroll_tabs_right")}"]`,
    )!;

    act(() => right.click());
    expect(strip.scrollBy).toHaveBeenCalledOnce();
    expect(strip.scrollBy).toHaveBeenCalledWith({
      left: 120,
      behavior: "smooth",
    });
  });

  it("scrolls the active tab into view when it changes", () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
    render({ activeId: "first" });
    scrollIntoView.mockClear();

    render({ activeId: "second" });
    expect(scrollIntoView).toHaveBeenCalled();
  });
});
