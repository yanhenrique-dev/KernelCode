import { defineFlagPref, subscribeToStorageKeys } from "./prefFactory";
import { readString, removeString, writeString } from "./storage";
import {
  WORKSPACE_THEME_DEFAULT,
  WORKSPACE_THEME_VARIABLE_NAMES,
  isWorkspaceThemeId,
  workspaceThemeVariables,
  type WorkspaceThemeId,
} from "./workspaceThemes";

export type ColorScheme = "dark" | "light";
export type ThemePreference = ColorScheme | "system";
export type DiffPalette = "default" | "colorblind" | "high-contrast";
export type TranscriptLayout = "full" | "chat";
export type ChangesView = "list" | "tree";

export const THEME_PREFERENCE_DEFAULT: ThemePreference = "dark";

/** Fired on `window` whenever the color scheme flips (detail: ColorScheme). */
export const SCHEME_CHANGE_EVENT = "kernelcode:schemechange";

export const DIFF_PALETTE_DEFAULT: DiffPalette = "default";

export const TRANSCRIPT_LAYOUT_DEFAULT: TranscriptLayout = "full";

const CHANGES_VIEW_DEFAULT: ChangesView = "list";

export const TRANSCRIPT_ANCHOR_DEFAULT = true;

/** Fired on `window` whenever prompt-to-top anchoring flips (detail: boolean). */
export const TRANSCRIPT_ANCHOR_CHANGE_EVENT =
  "kernelcode:transcriptanchorchange";

/** Fired on `window` whenever the transcript layout flips (detail: TranscriptLayout). */
export const TRANSCRIPT_LAYOUT_CHANGE_EVENT =
  "kernelcode:transcriptlayoutchange";

export const SHOW_EXCLUDED_FILES_DEFAULT = false;

/** Fired on `window` whenever the explorer excluded-files setting flips (detail: boolean). */
const SHOW_EXCLUDED_FILES_CHANGE_EVENT = "kernelcode:showexcludedfileschange";

export const SCHEME_KEY = "kernelcode.colorScheme";
export const WORKSPACE_THEME_KEY = "kernelcode.workspaceTheme";
const DIFF_PALETTE_KEY = "kernelcode.diffPalette";
const TRANSCRIPT_LAYOUT_KEY = "kernelcode.transcriptLayout";
const TRANSCRIPT_ANCHOR_KEY = "kernelcode.transcriptAnchor";
const CHANGES_VIEW_KEY = "kernelcode.changesView";
const SHOW_EXCLUDED_FILES_KEY = "kernelcode.showExcludedFiles";

export function loadWorkspaceTheme(): WorkspaceThemeId {
  const raw = readString(WORKSPACE_THEME_KEY);
  return isWorkspaceThemeId(raw) ? raw : WORKSPACE_THEME_DEFAULT;
}

export function saveWorkspaceTheme(value: WorkspaceThemeId) {
  if (!isWorkspaceThemeId(value)) return;
  if (value === WORKSPACE_THEME_DEFAULT) removeString(WORKSPACE_THEME_KEY);
  else writeString(WORKSPACE_THEME_KEY, value);
}

/**
 * The theme on the page. The native tint reads this rather than storage:
 * Settings applies a theme before saving it, and a stored read would tint
 * the window with the previous theme until the next apply.
 */
let appliedWorkspaceTheme: WorkspaceThemeId = WORKSPACE_THEME_DEFAULT;

/** The theme last painted, for readers that cannot inspect the storage order. */
export function appliedWorkspaceThemeId(): WorkspaceThemeId {
  return appliedWorkspaceTheme;
}

/** Sets both schemes' palettes at once; the stylesheet picks one by class, so
 * a scheme flip needs no reapply. Only the inset layout reads them. */
export function applyWorkspaceTheme(value: WorkspaceThemeId) {
  const next = isWorkspaceThemeId(value) ? value : WORKSPACE_THEME_DEFAULT;
  appliedWorkspaceTheme = next;
  const root = document.documentElement;
  for (const name of WORKSPACE_THEME_VARIABLE_NAMES)
    root.style.removeProperty(name);
  for (const [name, color] of Object.entries(workspaceThemeVariables(next)))
    root.style.setProperty(name, color);
  root.classList.toggle(
    "has-workspace-theme",
    next !== WORKSPACE_THEME_DEFAULT,
  );
  return next;
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "dark" || value === "light" || value === "system";
}

export function loadThemePreference(): ThemePreference {
  const raw = readString(SCHEME_KEY);
  return isThemePreference(raw) ? raw : THEME_PREFERENCE_DEFAULT;
}

export function saveThemePreference(value: ThemePreference) {
  if (isThemePreference(value)) writeString(SCHEME_KEY, value);
}

export function systemQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || !window.matchMedia) return null;
  return window.matchMedia("(prefers-color-scheme: light)");
}

function systemColorScheme(): ColorScheme {
  return systemQuery()?.matches ? "light" : "dark";
}

export function resolveColorScheme(value: ThemePreference): ColorScheme {
  return value === "system" ? systemColorScheme() : value;
}

export function isLightScheme(): boolean {
  return document.documentElement.classList.contains("theme-light");
}

function isDiffPalette(value: unknown): value is DiffPalette {
  return (
    value === "default" || value === "colorblind" || value === "high-contrast"
  );
}

export function loadDiffPalette(): DiffPalette {
  const raw = readString(DIFF_PALETTE_KEY);
  return isDiffPalette(raw) ? raw : DIFF_PALETTE_DEFAULT;
}

export function saveDiffPalette(value: DiffPalette) {
  if (isDiffPalette(value)) writeString(DIFF_PALETTE_KEY, value);
}

/** Swaps the diff color tokens in index.css via an html class. */
export function applyDiffPalette(value: DiffPalette) {
  const root = document.documentElement.classList;
  root.toggle("diff-palette-colorblind", value === "colorblind");
  root.toggle("diff-palette-high-contrast", value === "high-contrast");
  return value;
}

function isTranscriptLayout(value: unknown): value is TranscriptLayout {
  return value === "full" || value === "chat";
}

export function loadTranscriptLayout(): TranscriptLayout {
  const raw = readString(TRANSCRIPT_LAYOUT_KEY);
  return isTranscriptLayout(raw) ? raw : TRANSCRIPT_LAYOUT_DEFAULT;
}

export function saveTranscriptLayout(value: TranscriptLayout) {
  const next = isTranscriptLayout(value) ? value : TRANSCRIPT_LAYOUT_DEFAULT;
  writeString(TRANSCRIPT_LAYOUT_KEY, next);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<TranscriptLayout>(TRANSCRIPT_LAYOUT_CHANGE_EVENT, {
      detail: next,
    }),
  );
}

/** Layout changes reach this window and any other window on the same profile. */
export function subscribeTranscriptLayout(onStoreChange: () => void) {
  return subscribeToStorageKeys(
    TRANSCRIPT_LAYOUT_KEY,
    TRANSCRIPT_LAYOUT_CHANGE_EVENT,
    onStoreChange,
  );
}

function isChangesView(value: unknown): value is ChangesView {
  return value === "list" || value === "tree";
}

export function loadChangesView(): ChangesView {
  const raw = readString(CHANGES_VIEW_KEY);
  return isChangesView(raw) ? raw : CHANGES_VIEW_DEFAULT;
}

export function saveChangesView(value: ChangesView) {
  writeString(
    CHANGES_VIEW_KEY,
    isChangesView(value) ? value : CHANGES_VIEW_DEFAULT,
  );
}

const transcriptAnchor = defineFlagPref({
  key: TRANSCRIPT_ANCHOR_KEY,
  default: TRANSCRIPT_ANCHOR_DEFAULT,
  event: TRANSCRIPT_ANCHOR_CHANGE_EVENT,
});
export const loadTranscriptAnchor = transcriptAnchor.load;
export const saveTranscriptAnchor = transcriptAnchor.save;
export const subscribeTranscriptAnchor = transcriptAnchor.subscribe;

const showExcludedFiles = defineFlagPref({
  key: SHOW_EXCLUDED_FILES_KEY,
  default: SHOW_EXCLUDED_FILES_DEFAULT,
  event: SHOW_EXCLUDED_FILES_CHANGE_EVENT,
});
export const loadShowExcludedFiles = showExcludedFiles.load;
export const saveShowExcludedFiles = showExcludedFiles.save;
export const subscribeShowExcludedFiles = showExcludedFiles.subscribe;
