// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveLocale } from "../../../shared/lib/locale";
import { BellOff, Copy } from "../../../shared/ui/icons";
import type { ExplorerMenuItem } from "../../files/ui/ExplorerMenu";
import {
  TabGroupMenu,
  type TabGroupMenuExtraItem,
  type TabGroupMenuAction,
} from "./TabGroupMenu";

const logos = vi.hoisted(() => ({
  pickAndSetProjectLogo: vi.fn(async () => "/repo/logo.png" as string | null),
  clearProjectLogo: vi.fn(async () => {}),
}));

vi.mock("../../projects/model/projectLogos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../projects/model/projectLogos")>()),
  pickAndSetProjectLogo: logos.pickAndSetProjectLogo,
  clearProjectLogo: logos.clearProjectLogo,
}));

type Props = Parameters<typeof TabGroupMenu>[0];

const submenuItems: ExplorerMenuItem[] = [
  { kind: "item", id: "sub-one", label: "Sub one" },
];

let container: HTMLDivElement;
let root: Root;
let props: Props;

function render(overrides: Partial<Props> = {}) {
  props = { ...props, ...overrides };
  act(() => root.render(createElement(TabGroupMenu, props)));
}

function menu() {
  const element = document.querySelector<HTMLElement>(
    '[role="menu"][aria-label="Tab group actions"]',
  );
  if (!element) throw new Error("missing tab group menu");
  return element;
}

function menuItem(label: string, scope = menu()) {
  const element = [
    ...scope.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  ].find((button) => button.textContent?.startsWith(label));
  if (!element) throw new Error(`missing menu item ${label}`);
  return element;
}

function input() {
  const element = menu().querySelector<HTMLInputElement>(
    'input[aria-label="Group name"]',
  );
  if (!element) throw new Error("missing group name input");
  return element;
}

function setInputValue(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__TAURI_INTERNALS__", {
    convertFileSrc: (path: string) => path,
  });
  localStorage.clear();
  saveLocale("en");
  logos.pickAndSetProjectLogo.mockClear();
  logos.clearProjectLogo.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  props = {
    x: 20,
    y: 30,
    groupId: "group-1",
    label: "Group One",
    colorIndex: 1,
    customColor: null,
    currentColor: "hsl(211 92% 62%)",
    logoPath: null,
    mascotName: null,
    mascotProject: "group-1",
    onRename: vi.fn(),
    onColorChange: vi.fn(),
    onCustomColorChange: vi.fn(),
    onMascotChange: vi.fn(),
    onLogoChange: vi.fn(),
    onPick: vi.fn(),
    onClose: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("renders the appearance controls and the default action order", () => {
  render();

  expect(menu().className).toContain("p-2");
  expect(input().value).toBe("Group One");
  expect(document.activeElement).toBe(input());
  expect(menu().textContent).toContain("Color");
  expect(menu().textContent).toContain("Mascot");
  expect(
    [...menu().querySelectorAll('[role="separator"]')].length,
  ).toBe(3);

  const labels = [
    ...menu().querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  ].map((button) => button.textContent);
  expect(labels).toEqual([
    expect.stringContaining("New tab in group"),
    expect.stringContaining("Move group to new window"),
    expect.stringContaining("Close group"),
    expect.stringContaining("Ungroup"),
    expect.stringContaining("Delete group"),
  ]);
});

it("commits the trimmed name on blur and on Enter closes", () => {
  render();
  const field = input();
  act(() => setInputValue(field, "  Renamed group  "));
  act(() => field.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  expect(props.onRename).toHaveBeenCalledWith("group-1", "Renamed group");

  act(() => setInputValue(field, "Second name"));
  act(() => {
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
  expect(props.onRename).toHaveBeenLastCalledWith("group-1", "Second name");
  expect(props.onClose).toHaveBeenCalled();
});

it("routes action rows through onPick", () => {
  const onPick = vi.fn<(action: TabGroupMenuAction) => void>();
  render({ onPick });

  act(() => menuItem("New tab").click());
  act(() => menuItem("Delete group").click());

  expect(onPick.mock.calls).toEqual([["new-tab"], ["delete-group"]]);
});

it("picks group colors and toggles the custom color picker", () => {
  const onColorChange = vi.fn();
  render({ onColorChange });

  act(() => menu().querySelector<HTMLButtonElement>('[aria-label="Color 1"]')!.click());
  expect(onColorChange).toHaveBeenLastCalledWith("group-1", null);

  act(() => menu().querySelector<HTMLButtonElement>('[aria-label="Color 4"]')!.click());
  expect(onColorChange).toHaveBeenLastCalledWith("group-1", 3);

  const custom = menu().querySelector<HTMLButtonElement>(
    '[aria-label="Custom color"]',
  )!;
  expect(custom.getAttribute("aria-expanded")).toBe("false");
  act(() => custom.click());
  expect(
    menu().querySelector<HTMLButtonElement>('[aria-label="Custom color"]')!
      .getAttribute("aria-expanded"),
  ).toBe("true");
});

it("picks a mascot and marks the active one", () => {
  const onMascotChange = vi.fn();
  render({ onMascotChange });

  const swatches = [
    ...menu().querySelectorAll<HTMLButtonElement>('[aria-pressed]'),
  ].filter((button) => button.getAttribute("aria-label")?.startsWith("Mascot "));
  expect(swatches.length).toBeGreaterThan(0);
  expect(swatches.filter((button) => button.getAttribute("aria-pressed") === "true"))
    .toHaveLength(1);

  act(() => swatches[1].click());
  expect(onMascotChange).toHaveBeenLastCalledWith(
    "group-1",
    swatches[1].getAttribute("aria-label")!.replace("Mascot ", ""),
  );
});

it("shows an extra row with its description, separator and footer", () => {
  const extraItems: TabGroupMenuExtraItem[] = [
    {
      id: "copy",
      label: "Copy group",
      description: "Copies the group",
      icon: Copy,
      sepBefore: true,
    },
  ];
  const onExtraPick = vi.fn(() => true);
  render({
    extraItems,
    onExtraPick,
    footer: createElement("p", { "data-testid": "footer" }, "Footer"),
  });

  const row = menuItem("Copy group");
  expect(row.textContent).toContain("Copies the group");
  expect(menu().querySelector('[data-testid="footer"]')?.textContent).toBe(
    "Footer",
  );
  expect(
    [...menu().querySelectorAll('[role="separator"]')].length,
  ).toBe(5);

  act(() => row.click());
  expect(onExtraPick).toHaveBeenCalledWith("copy");
  expect(props.onClose).toHaveBeenCalled();
});

it("keeps the menu open when an extra action returns false", () => {
  const onExtraPick = vi.fn(() => false);
  render({
    extraItems: [{ id: "copy", label: "Copy group", icon: Copy }],
    onExtraPick,
  });

  act(() => menuItem("Copy group").click());
  expect(onExtraPick).toHaveBeenCalledWith("copy");
  expect(props.onClose).not.toHaveBeenCalled();
});

it("renders a leading action before the name field", () => {
  const onExtraPick = vi.fn(() => true);
  render({
    leadingAction: {
      id: "notifications-resume",
      label: "Resume notifications",
      description: "Muted until tomorrow",
      icon: BellOff,
    },
    onExtraPick,
  });

  const leading = menuItem("Resume notifications");
  expect(leading.textContent).toContain("Muted until tomorrow");
  expect(input().compareDocumentPosition(leading)).toBe(
    Node.DOCUMENT_POSITION_PRECEDING,
  );

  act(() => leading.click());
  expect(onExtraPick).toHaveBeenCalledWith("notifications-resume");
  expect(props.onClose).toHaveBeenCalled();
});

it("hides the default actions but keeps extra rows when asked", () => {
  render({
    showActions: false,
    extraItems: [{ id: "copy", label: "Copy group", icon: Copy }],
  });

  expect(menu().textContent).not.toContain("New tab in group");
  expect(menuItem("Copy group")).toBeTruthy();
  expect(menu().querySelector('[role="separator"]')).not.toBeNull();
});

it("opens an extra item's submenu and picks from it", () => {
  const onExtraPick = vi.fn(() => true);
  render({
    extraItems: [
      {
        id: "more",
        label: "More actions",
        icon: Copy,
        submenu: submenuItems,
      },
    ],
    onExtraPick,
  });

  act(() => menuItem("More actions").click());
  const submenu = document.querySelector<HTMLElement>(
    '[role="menu"][aria-label="More actions"]',
  );
  expect(submenu).not.toBeNull();
  expect(menuItem("Sub one", submenu!).textContent).toBe("Sub one");

  act(() => menuItem("Sub one", submenu!).click());
  expect(onExtraPick).toHaveBeenCalledWith("sub-one");
  expect(props.onClose).toHaveBeenCalled();
});

it("adds and removes the project logo", async () => {
  render({ logoProject: "/repo" });

  const add = menu().querySelector<HTMLButtonElement>(
    '[aria-label="Add project logo"]',
  )!;
  await act(async () => add.click());
  expect(logos.pickAndSetProjectLogo).toHaveBeenCalledWith("/repo");
  expect(props.onLogoChange).toHaveBeenCalled();
  expect(props.onClose).toHaveBeenCalled();

  render({ logoPath: "/repo/logo.png" });
  await act(async () =>
    menu()
      .querySelector<HTMLButtonElement>('[aria-label="Remove project logo"]')!
      .click(),
  );
  expect(logos.clearProjectLogo).toHaveBeenCalledWith("/repo");
  expect(props.onLogoChange).toHaveBeenCalledTimes(2);
});
