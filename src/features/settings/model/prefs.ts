import { defineFlagPref, subscribeToStorageKeys } from "./prefFactory";
import { readNumber, readString, writeNumber, writeString } from "./storage";
import { SETTINGS_SECTIONS, type SettingsSectionId } from "./catalog";

/**
 * The preferences that are a single switch, a number or a short choice, each
 * with its own storage key and its own change event.
 */

const SECTION_KEY = "kernelcode.settingsSection";

const SETTINGS_SECTION_DEFAULT: SettingsSectionId = "general";

export function isSettingsSectionId(
  value: unknown,
): value is SettingsSectionId {
  return SETTINGS_SECTIONS.some((section) => section.id === value);
}

export function loadSettingsSection(): SettingsSectionId {
  const raw = readString(SECTION_KEY);
  return isSettingsSectionId(raw) ? raw : SETTINGS_SECTION_DEFAULT;
}

export function saveSettingsSection(id: SettingsSectionId): void {
  writeString(SECTION_KEY, isSettingsSectionId(id) ? id : SETTINGS_SECTION_DEFAULT);
}

const COMPOSER_RUNNER_KEY = "kernelcode.composerRunner";

const FOLLOW_UP_BEHAVIOR_KEY = "kernelcode.followUpBehavior";

const COMPOSER_EFFORT_VISIBLE_KEY = "kernelcode.composerEffortVisible";

const MODEL_CONTROLS_KEY = "kernelcode.modelControls";

const FILE_TAB_MODE_KEY = "kernelcode.fileTabMode";

const TAB_ANIMATIONS_ENABLED_KEY = "kernelcode.tabAnimationsEnabled";

const COLLAPSED_PROJECT_RAIL_MODE_KEY = "kernelcode.collapsedProjectRailMode";

export type FollowUpBehavior = "steer" | "queue";

export const FOLLOW_UP_BEHAVIOR_DEFAULT: FollowUpBehavior = "steer";

/** Fired on `window` when the busy-turn follow-up behavior flips. */
const FOLLOW_UP_BEHAVIOR_CHANGE_EVENT = "kernelcode:follow-up-behavior-change";

function isFollowUpBehavior(value: unknown): value is FollowUpBehavior {
  return value === "queue" || value === "steer";
}

export function loadFollowUpBehavior(): FollowUpBehavior {
  const raw = readString(FOLLOW_UP_BEHAVIOR_KEY);
  return isFollowUpBehavior(raw) ? raw : FOLLOW_UP_BEHAVIOR_DEFAULT;
}

export function saveFollowUpBehavior(value: FollowUpBehavior): void {
  const next = isFollowUpBehavior(value) ? value : FOLLOW_UP_BEHAVIOR_DEFAULT;
  writeString(FOLLOW_UP_BEHAVIOR_KEY, next);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<FollowUpBehavior>(FOLLOW_UP_BEHAVIOR_CHANGE_EVENT, {
      detail: next,
    }),
  );
}

/** Follow-ups reach this window and any other window on the same profile. */
export function subscribeFollowUpBehavior(
  onStoreChange: () => void,
): () => void {
  return subscribeToStorageKeys(
    FOLLOW_UP_BEHAVIOR_KEY,
    FOLLOW_UP_BEHAVIOR_CHANGE_EVENT,
    onStoreChange,
  );
}

export type FileTabMode = "pane" | "workspace";

export const FILE_TAB_MODE_DEFAULT: FileTabMode = "pane";

/** Choose whether an ordinary file joins the active pane or gets a top tab. */
export function loadFileTabMode(): FileTabMode {
  const raw = readString(FILE_TAB_MODE_KEY);
  return raw === "pane" || raw === "workspace" ? raw : FILE_TAB_MODE_DEFAULT;
}

export function saveFileTabMode(value: FileTabMode): void {
  const next =
    value === "pane" || value === "workspace" ? value : FILE_TAB_MODE_DEFAULT;
  writeString(FILE_TAB_MODE_KEY, next);
}

export const TAB_ANIMATIONS_ENABLED_DEFAULT = false;

const tabAnimations = defineFlagPref({
  key: TAB_ANIMATIONS_ENABLED_KEY,
  default: TAB_ANIMATIONS_ENABLED_DEFAULT,
});
export const loadTabAnimationsEnabled = tabAnimations.load;
export const saveTabAnimationsEnabled = tabAnimations.save;

export type CollapsedProjectRailMode = "compact" | "hidden";

export const COLLAPSED_PROJECT_RAIL_MODE_DEFAULT: CollapsedProjectRailMode =
  "hidden";

const COLLAPSED_PROJECT_RAIL_MODE_CHANGE_EVENT =
  "kernelcode:collapsed-project-rail-mode-change";

export function loadCollapsedProjectRailMode(): CollapsedProjectRailMode {
  const raw = readString(COLLAPSED_PROJECT_RAIL_MODE_KEY);
  return raw === "compact" || raw === "hidden"
    ? raw
    : COLLAPSED_PROJECT_RAIL_MODE_DEFAULT;
}

export function saveCollapsedProjectRailMode(
  value: CollapsedProjectRailMode,
): void {
  const next =
    value === "compact" || value === "hidden"
      ? value
      : COLLAPSED_PROJECT_RAIL_MODE_DEFAULT;
  writeString(COLLAPSED_PROJECT_RAIL_MODE_KEY, next);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<CollapsedProjectRailMode>(
      COLLAPSED_PROJECT_RAIL_MODE_CHANGE_EVENT,
      { detail: value },
    ),
  );
}

export type ModelControls = "menu" | "beside";

export const MODEL_CONTROLS_DEFAULT: ModelControls = "beside";

/** Fired on `window` when the composer model controls setting flips. */
const MODEL_CONTROLS_CHANGE_EVENT = "kernelcode:model-controls-change";

export function loadModelControls(): ModelControls {
  const raw = readString(MODEL_CONTROLS_KEY);
  if (raw === "menu" || raw === "beside") return raw;
  if (raw == null) {
    // Migrate the previous effort-control toggle: on means beside the picker.
    const legacy = readString(COMPOSER_EFFORT_VISIBLE_KEY);
    if (legacy === "1" || legacy === "true") return "beside";
  }
  return MODEL_CONTROLS_DEFAULT;
}

export function saveModelControls(value: ModelControls): void {
  const next =
    value === "menu" || value === "beside" ? value : MODEL_CONTROLS_DEFAULT;
  writeString(MODEL_CONTROLS_KEY, next);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ModelControls>(MODEL_CONTROLS_CHANGE_EVENT, {
      detail: next,
    }),
  );
}

export function subscribeModelControls(onStoreChange: () => void): () => void {
  return subscribeToStorageKeys(
    MODEL_CONTROLS_KEY,
    MODEL_CONTROLS_CHANGE_EVENT,
    onStoreChange,
  );
}

export const COMPOSER_RUNNER_DEFAULT = false;

/** Fired on `window` when the composer mascot setting flips. */
const COMPOSER_RUNNER_CHANGE_EVENT_VALUE = "kernelcode:composer-runner-change";
const composerRunner = defineFlagPref({
  key: COMPOSER_RUNNER_KEY,
  default: COMPOSER_RUNNER_DEFAULT,
  event: COMPOSER_RUNNER_CHANGE_EVENT_VALUE,
});
export const COMPOSER_RUNNER_CHANGE_EVENT = COMPOSER_RUNNER_CHANGE_EVENT_VALUE;
export const loadComposerRunner = composerRunner.load;
export const saveComposerRunner = composerRunner.save;
export const subscribeComposerRunner = composerRunner.subscribe;

const NOTES_ENABLED_KEY = "kernelcode.notesEnabled";

export const NOTES_ENABLED_DEFAULT = true;

const notesEnabled = defineFlagPref({
  key: NOTES_ENABLED_KEY,
  default: NOTES_ENABLED_DEFAULT,
  event: "kernelcode:notes-enabled-change",
});
export const loadNotesEnabled = notesEnabled.load;
export const saveNotesEnabled = notesEnabled.save;
export const subscribeNotesEnabled = notesEnabled.subscribe;

/**
 * Agent read access to Notes. Separate from `notesEnabled`, which only hides
 * the UI. Private note bodies never enter a turn unless the user opts in.
 */
const AGENT_NOTES_KEY = "kernelcode.agentNotesEnabled";
export const AGENT_NOTES_DEFAULT = false;
const agentNotesEnabled = defineFlagPref({
  key: AGENT_NOTES_KEY,
  default: AGENT_NOTES_DEFAULT,
  event: "kernelcode:agent-notes-change",
});
export const loadAgentNotesEnabled = agentNotesEnabled.load;
export const saveAgentNotesEnabled = agentNotesEnabled.save;
export const subscribeAgentNotesEnabled = agentNotesEnabled.subscribe;

const MONOS_ENABLED_KEY = "kernelcode.monosEnabled";

const MONOS_ENABLED_DEFAULT = true;

const monosEnabled = defineFlagPref({
  key: MONOS_ENABLED_KEY,
  default: MONOS_ENABLED_DEFAULT,
  event: "kernelcode:monos-enabled-change",
});
/** Whether monos show in the title bar at all, across every project. */
export const loadMonosEnabled = monosEnabled.load;
export const saveMonosEnabled = monosEnabled.save;
export const subscribeMonosEnabled = monosEnabled.subscribe;

const LIVE_AGENTS_ENABLED_KEY = "kernelcode.liveAgentsEnabled";

export const LIVE_AGENTS_ENABLED_DEFAULT = true;

const liveAgentsEnabled = defineFlagPref({
  key: LIVE_AGENTS_ENABLED_KEY,
  default: LIVE_AGENTS_ENABLED_DEFAULT,
  event: "kernelcode:live-agents-enabled-change",
});
export const loadLiveAgentsEnabled = liveAgentsEnabled.load;
export const saveLiveAgentsEnabled = liveAgentsEnabled.save;
export const subscribeLiveAgentsEnabled = liveAgentsEnabled.subscribe;

const GRID_ARCADE_ENABLED_KEY = "kernelcode.gridArcadeEnabled";

export const GRID_ARCADE_ENABLED_DEFAULT = false;

const gridArcadeEnabled = defineFlagPref({
  key: GRID_ARCADE_ENABLED_KEY,
  default: GRID_ARCADE_ENABLED_DEFAULT,
  event: "kernelcode:grid-arcade-enabled-change",
});
export const loadGridArcadeEnabled = gridArcadeEnabled.load;
export const saveGridArcadeEnabled = gridArcadeEnabled.save;
export const subscribeGridArcadeEnabled = gridArcadeEnabled.subscribe;

const DIFF_VIEWER_KEY = "kernelcode.diffViewer";

export type DiffViewer = "editor" | "unified";

export const DIFF_VIEWER_DEFAULT: DiffViewer = "editor";

/** Fired on `window` when the working-tree diff layout flips. */
const DIFF_VIEWER_CHANGE_EVENT = "kernelcode:diff-viewer-change";

function isDiffViewer(value: unknown): value is DiffViewer {
  return value === "editor" || value === "unified";
}

export function loadDiffViewer(): DiffViewer {
  const raw = readString(DIFF_VIEWER_KEY);
  return isDiffViewer(raw) ? raw : DIFF_VIEWER_DEFAULT;
}

export function saveDiffViewer(value: DiffViewer): void {
  const next = isDiffViewer(value) ? value : DIFF_VIEWER_DEFAULT;
  writeString(DIFF_VIEWER_KEY, next);
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<DiffViewer>(DIFF_VIEWER_CHANGE_EVENT, { detail: next }),
  );
}

export function subscribeDiffViewer(onStoreChange: () => void): () => void {
  return subscribeToStorageKeys(
    DIFF_VIEWER_KEY,
    DIFF_VIEWER_CHANGE_EVENT,
    onStoreChange,
  );
}

const FORMAT_ON_SAVE_KEY = "kernelcode.formatOnSave";

export const FORMAT_ON_SAVE_DEFAULT = true;

/** Fired on `window` when the editor format-on-save switch flips. */
const FORMAT_ON_SAVE_CHANGE_EVENT = "kernelcode:format-on-save-change";

const formatOnSave = defineFlagPref({
  key: FORMAT_ON_SAVE_KEY,
  default: FORMAT_ON_SAVE_DEFAULT,
  event: FORMAT_ON_SAVE_CHANGE_EVENT,
});
export const loadFormatOnSave = formatOnSave.load;
export const saveFormatOnSave = formatOnSave.save;
export const subscribeFormatOnSave = formatOnSave.subscribe;

const AUTOSAVE_KEY = "kernelcode.autosave";

export const AUTOSAVE_DEFAULT = false;

const autosave = defineFlagPref({
  key: AUTOSAVE_KEY,
  default: AUTOSAVE_DEFAULT,
  event: "kernelcode:autosave-change",
  eventDetail: false,
});
export const loadAutosave = autosave.load;
export const saveAutosave = autosave.save;
export const subscribeAutosave = autosave.subscribe;

const IDLE_AGENT_LIMIT_KEY = "kernelcode.idleAgentLimit";

/** How many finished conversations keep their agent CLI warm. */
export const IDLE_AGENT_LIMITS = [0, 1, 2, 3, 5] as const;
export type IdleAgentLimit = (typeof IDLE_AGENT_LIMITS)[number];
const IDLE_AGENT_LIMIT_DEFAULT: IdleAgentLimit = 3;

export function loadIdleAgentLimit(): IdleAgentLimit {
  const raw = readNumber(IDLE_AGENT_LIMIT_KEY);
  return (
    IDLE_AGENT_LIMITS.find((limit) => limit === raw) ?? IDLE_AGENT_LIMIT_DEFAULT
  );
}

export function saveIdleAgentLimit(value: IdleAgentLimit): void {
  writeNumber(IDLE_AGENT_LIMIT_KEY, value);
}

const OPENCODE_SSE_FILTER_KEY = "kernelcode.opencode.sseFilter";

export const OPENCODE_SSE_FILTER_DEFAULT = false;

/**
 * Ask the server to deliver only the event types the app handles. Off by
 * default: with the filter on, the app no longer receives event types from
 * newer OpenCode releases, which silences the unknown-event counter.
 */
const opencodeSseFilter = defineFlagPref({
  key: OPENCODE_SSE_FILTER_KEY,
  default: OPENCODE_SSE_FILTER_DEFAULT,
  event: "kernelcode:opencode-sse-filter-change",
});
export const loadOpenCodeSseFilter = opencodeSseFilter.load;
export const saveOpenCodeSseFilter = opencodeSseFilter.save;
export const subscribeOpenCodeSseFilter = opencodeSseFilter.subscribe;

