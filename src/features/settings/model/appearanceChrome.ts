import { defineFlagPref } from "./prefFactory";
import {
  readJson,
  readNumber,
  readString,
  writeJson,
  writeNumber,
  writeString,
} from "./storage";
import { clamp } from "./themeTint";

export const OPACITY_KEY = "kernelcode.sidebarOpacity";
export const INTERFACE_BLUR_KEY = "kernelcode.interfaceBlur";
const PROJECT_RAIL_OPEN_KEY = "kernelcode.projectRailOpen";
const SESSION_SIDEBAR_OPEN_KEY = "kernelcode.sessionSidebarOpen";
const RIGHT_PANEL_OPEN_KEY = "kernelcode.rightPanelOpen";
const RIGHT_PANEL_TAB_KEY = "kernelcode.rightPanelTab";
const RIGHT_PANEL_TAB_ORDER_KEY = "kernelcode.rightPanelTabOrder";
const RIGHT_PANEL_WIDTH_KEY = "kernelcode.rightPanelWidth";
const SIDEBAR_TAB_ORDER_KEY = "kernelcode.sidebarTabOrder";
const PROJECT_RAIL_WIDTH_KEY = "kernelcode.projectRailWidth";

let frostSyncFrame = 0;

export type SidebarTabId = "files" | "sessions" | "changes" | "inbox";

const DEFAULT_SIDEBAR_TAB_ORDER: SidebarTabId[] = [
  "sessions",
  "inbox",
  "files",
  "changes",
];

export const SIDEBAR_OPACITY_MIN = 0.15;
export const SIDEBAR_OPACITY_MAX = 1;
export const SIDEBAR_OPACITY_DEFAULT = 0.85;

/** Backdrop blur of the surfaces inside the window: popovers, notices,
 * pickers and dialogs. Independent from the window blur above. */
export const INTERFACE_BLUR_MIN = 0;
export const INTERFACE_BLUR_MAX = 48;
export const INTERFACE_BLUR_DEFAULT = 24;

export const PROJECT_RAIL_WIDTH_MIN = 180;
export const PROJECT_RAIL_WIDTH_MAX = 360;
export const PROJECT_RAIL_WIDTH_DEFAULT = 200;

export const RIGHT_PANEL_WIDTH_MIN = 220;
export const RIGHT_PANEL_WIDTH_MAX = 640;
export const RIGHT_PANEL_WIDTH_DEFAULT = 288;

export function loadSidebarOpacity(): number {
  return clamp(
    readNumber(OPACITY_KEY) ?? SIDEBAR_OPACITY_DEFAULT,
    SIDEBAR_OPACITY_MIN,
    SIDEBAR_OPACITY_MAX,
  );
}

export function saveSidebarOpacity(value: number) {
  writeNumber(
    OPACITY_KEY,
    clamp(value, SIDEBAR_OPACITY_MIN, SIDEBAR_OPACITY_MAX),
  );
}

export function applySidebarOpacity(value: number) {
  const next = clamp(value, SIDEBAR_OPACITY_MIN, SIDEBAR_OPACITY_MAX);
  document.documentElement.style.setProperty("--sidebar-opacity", String(next));
  return next;
}

export function loadInterfaceBlur(): number {
  return Math.round(
    clamp(
      readNumber(INTERFACE_BLUR_KEY) ?? INTERFACE_BLUR_DEFAULT,
      INTERFACE_BLUR_MIN,
      INTERFACE_BLUR_MAX,
    ),
  );
}

export function saveInterfaceBlur(value: number) {
  writeNumber(
    INTERFACE_BLUR_KEY,
    Math.round(clamp(value, INTERFACE_BLUR_MIN, INTERFACE_BLUR_MAX)),
  );
}

/**
 * The glass surfaces use Tailwind's `backdrop-blur-xl`, which reads
 * `--blur-xl`. Overriding the variable on the root repaints every popover,
 * toast, picker and dialog at once, without touching the window blur.
 */
export function applyInterfaceBlur(value: number) {
  const next = Math.round(clamp(value, INTERFACE_BLUR_MIN, INTERFACE_BLUR_MAX));
  const root = document.documentElement;
  root.style.setProperty("--blur-xl", `${next}px`);
  // The composer frost reads its own variable: it must follow the interface
  // slider without dragging the window glass along.
  root.style.setProperty("--frost-blur", `${next}px`);
  // Zero is not "no blur, same glass": a translucent card with nothing behind
  // it just lets the transcript read through its own text. Those surfaces turn
  // solid at that value instead.
  root.toggleAttribute("data-frost-solid", next === 0);
  // WebKitGTK recomposites a backdrop-filter only when the surface's own style
  // changes; a custom property on the root alone can leave the previous blur
  // painted. Re-declare the filter on those surfaces for one frame.
  root.classList.remove("frost-blur-sync");
  void root.offsetWidth;
  root.classList.add("frost-blur-sync");
  cancelAnimationFrame(frostSyncFrame);
  frostSyncFrame = window.requestAnimationFrame(() => {
    root.classList.remove("frost-blur-sync");
  });
  return next;
}

function isSidebarTabId(value: unknown): value is SidebarTabId {
  return (
    value === "files" ||
    value === "sessions" ||
    value === "changes" ||
    value === "inbox"
  );
}

const projectRailOpen = defineFlagPref({
  key: PROJECT_RAIL_OPEN_KEY,
  default: true,
});
export const loadProjectRailOpen = projectRailOpen.load;
export const saveProjectRailOpen = projectRailOpen.save;

const sessionSidebarOpen = defineFlagPref({
  key: SESSION_SIDEBAR_OPEN_KEY,
  default: true,
});
export const loadSessionSidebarOpen = sessionSidebarOpen.load;
export const saveSessionSidebarOpen = sessionSidebarOpen.save;

/** The inset layout's project tools beside the card. */
export type RightPanelTab = "files" | "changes" | "graph" | "tasks";

function isRightPanelTab(value: unknown): value is RightPanelTab {
  return (
    value === "files" ||
    value === "changes" ||
    value === "graph" ||
    value === "tasks"
  );
}

const rightPanelOpen = defineFlagPref({
  key: RIGHT_PANEL_OPEN_KEY,
  default: false,
});
export const loadRightPanelOpen = rightPanelOpen.load;
export const saveRightPanelOpen = rightPanelOpen.save;

export function loadRightPanelTab(): RightPanelTab {
  const value = readString(RIGHT_PANEL_TAB_KEY);
  return isRightPanelTab(value) ? value : "files";
}

export function saveRightPanelTab(value: RightPanelTab) {
  if (isRightPanelTab(value)) writeString(RIGHT_PANEL_TAB_KEY, value);
}

export function loadRightPanelTabOrder(): RightPanelTab[] {
  // Preserve the Explorer/Changes order from before Graph had its own tab.
  const defaults: RightPanelTab[] = [
    ...loadSidebarTabOrder().filter(
      (tab) => tab === "files" || tab === "changes",
    ),
    "graph",
    "tasks",
  ];
  const parsed = readJson<unknown>(RIGHT_PANEL_TAB_ORDER_KEY, null);
  if (!Array.isArray(parsed)) return defaults;
  const next = [...new Set(parsed.filter(isRightPanelTab))];
  for (const tab of defaults) {
    if (!next.includes(tab)) next.push(tab);
  }
  return next;
}

export function saveRightPanelTabOrder(value: RightPanelTab[]) {
  const order = Array.isArray(value)
    ? [...new Set(value.filter(isRightPanelTab))]
    : [];
  writeJson(RIGHT_PANEL_TAB_ORDER_KEY, order);
}

export function loadRightPanelWidth(): number {
  return Math.round(
    clamp(
      readNumber(RIGHT_PANEL_WIDTH_KEY) ?? RIGHT_PANEL_WIDTH_DEFAULT,
      RIGHT_PANEL_WIDTH_MIN,
      RIGHT_PANEL_WIDTH_MAX,
    ),
  );
}

export function saveRightPanelWidth(value: number) {
  writeNumber(
    RIGHT_PANEL_WIDTH_KEY,
    Math.round(clamp(value, RIGHT_PANEL_WIDTH_MIN, RIGHT_PANEL_WIDTH_MAX)),
  );
}

export function loadSidebarTabOrder(): SidebarTabId[] {
  const parsed = readJson<unknown>(SIDEBAR_TAB_ORDER_KEY, null);
  if (!Array.isArray(parsed)) return [...DEFAULT_SIDEBAR_TAB_ORDER];
  const next = parsed.filter(isSidebarTabId);
  for (const id of DEFAULT_SIDEBAR_TAB_ORDER) {
    if (!next.includes(id)) next.push(id);
  }
  return next.length === DEFAULT_SIDEBAR_TAB_ORDER.length
    ? next
    : [...DEFAULT_SIDEBAR_TAB_ORDER];
}

export function saveSidebarTabOrder(order: SidebarTabId[]) {
  const next = Array.isArray(order)
    ? [...new Set(order.filter(isSidebarTabId))]
    : [];
  writeJson(SIDEBAR_TAB_ORDER_KEY, next);
}

export function loadProjectRailWidth(): number {
  return Math.round(
    clamp(
      readNumber(PROJECT_RAIL_WIDTH_KEY) ?? PROJECT_RAIL_WIDTH_DEFAULT,
      PROJECT_RAIL_WIDTH_MIN,
      PROJECT_RAIL_WIDTH_MAX,
    ),
  );
}

export function saveProjectRailWidth(value: number) {
  writeNumber(
    PROJECT_RAIL_WIDTH_KEY,
    Math.round(clamp(value, PROJECT_RAIL_WIDTH_MIN, PROJECT_RAIL_WIDTH_MAX)),
  );
}
