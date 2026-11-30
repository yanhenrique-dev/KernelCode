import { play, set, unlock, type CueName } from "@foleyjs/core";
import type { LinkedWorkItemUpdateCard } from "../../inbox/model/linkedWorkItemActivity";
import { loadNotificationsEnabled } from "../../notifications/data/notifications";
import {
  allowsProjectNotification,
  type NotificationSubject,
} from "../../notifications/model/notificationPreferences";
import { inboxNotificationProject } from "../../notifications/model/notificationProjects";
import { readNumber, writeNumber } from "./storage";
import { defineFlagPref } from "./prefFactory";
import {
  isPrimarySoundWindow,
  playCueNative,
} from "./soundBridge";

const KEY = "kernelcode.sounds";
const ENABLED_AT_KEY = "kernelcode.soundsEnabledAt";
/** Legacy key, deliberately ignored before S5; now stores volume as 0–100. */
const VOLUME_KEY = "kernelcode.soundsVolume";

export const SOUNDS_DEFAULT = true;

/** UI percentage; 50 is the default and maps to the long-standing 0.5 mix. */
export const SOUNDS_VOLUME_DEFAULT = 50;
export const SOUNDS_VOLUME = SOUNDS_VOLUME_DEFAULT / 100;

/** A cue landing this soon after another plays softer, so stacked cues do not
 * jump; Foley has a limiter, but two cues at full trim can still read loud. */
const STACK_WINDOW_MS = 90;
const STACK_SCALE = 0.5;
let lastCueAt = 0;

/**
 * A burst of finished turns (or of pending approvals) should be heard once.
 * 600 ms covers two or three sessions ending about 100 ms apart and still
 * lets a later event, a second later, sound again. Family is the cue key, so
 * a success and a ping never suppress each other.
 */
const COALESCE_WINDOW_MS = 600;
type FamilyCue = { at: number; projectId: string };
const lastFamilyCue = new Map<SoundCue, FamilyCue>();

export const SOUNDS_CHANGE_EVENT = "kernelcode:sounds-change";

const soundsEnabledPref = defineFlagPref({
  key: KEY,
  default: SOUNDS_DEFAULT,
  event: SOUNDS_CHANGE_EVENT,
  // A blocked localStorage must not resurrect the default "on" in this window.
  keepOnWriteFailure: true,
});

type SoundCue =
  | "turnFinished"
  | "inputRequested"
  | "inboxUnseen"
  | "linkedActivity"
  | "updateAvailable"
  | "switch"
  | "copy";

/**
 * Cue names on the Foley palette. Semantics, not catalog order: `warning` is
 * the cue for "blocked until the user answers", `chime` for "a result is
 * there", `success` for confirmed completion. Copy stays quiet on purpose.
 */
type CueDefinition = {
  name: CueName;
  /** Per-cue trim: a high glass bell reads louder than a low mallet chord. */
  trim?: number;
};

const CUES: Record<SoundCue, CueDefinition> = {
  turnFinished: { name: "success", trim: 0.9 },
  inputRequested: { name: "ping", trim: 0.75 },
  inboxUnseen: { name: "chime", trim: 0.8 },
  linkedActivity: { name: "bubble", trim: 0.8 },
  updateAvailable: { name: "chime", trim: 0.65 },
  switch: { name: "switch", trim: 0.9 },
  copy: { name: "tap", trim: 0.7 },
};

function playCues(definition: CueDefinition, volume: number): void {
  try {
    play(definition.name, volume < 1 ? { volume } : undefined);
  } catch {
    // Web Audio is unavailable (tests, or a WebKitGTK without a sink). A cue
    // must never break the action that triggered it.
  }
}

/** Tauri injects `globalThis.isTauri` in the desktop webview. */
function isTauriRuntime(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    Boolean((globalThis as { isTauri?: boolean }).isTauri)
  );
}

/** Play through the Rust host when running as the desktop app. */
function playNative(cue: SoundCue, volume: number): boolean {
  if (!isTauriRuntime()) return false;
  void playCueNative(cue, volume).catch(() => undefined);
  return true;
}

function unlockAudio(): void {
  try {
    unlock();
  } catch {
    // Same: no Web Audio is a silent feature, not a failure.
  }
}

export function subscribeSoundsEnabled(onStoreChange: () => void): () => void {
  const offSounds = soundsEnabledPref.subscribe(onStoreChange);
  if (typeof window === "undefined") return offSounds;
  const onStorage = (event: StorageEvent) => {
    if (event.key === VOLUME_KEY || event.key === null) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    offSounds();
    window.removeEventListener("storage", onStorage);
  };
}

export function loadSoundsEnabled(): boolean {
  return soundsEnabledPref.load();
}

/** Volume percentage (0–100); 0 is mute while the toggle stays independent. */
export function loadSoundsVolume(): number {
  const raw = readNumber(VOLUME_KEY);
  if (raw == null || !Number.isFinite(raw)) return SOUNDS_VOLUME_DEFAULT;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

export function saveSoundsVolume(value: number): void {
  const next = Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : SOUNDS_VOLUME_DEFAULT;
  writeNumber(VOLUME_KEY, next);
  applySoundEngine();
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SOUNDS_CHANGE_EVENT));
}

export function saveSoundsEnabled(value: boolean): void {
  const resuming = value && !loadSoundsEnabled();
  if (resuming) writeNumber(ENABLED_AT_KEY, Date.now());
  soundsEnabledPref.save(value);
  applySoundEngine();
  // Enabling is a user gesture; WebKitGTK only starts Web Audio inside it.
  // The desktop app plays through Rust, which has no autoplay policy.
  if (value && !isTauriRuntime()) unlockAudio();
}

// Memoized so a cue burst does not re-assert the same engine state.
let appliedEngine: string | undefined;

function applySoundEngine() {
  const enabled = loadSoundsEnabled();
  const volume = loadSoundsVolume() / 100;
  const state = `${enabled}:${volume}`;
  if (state === appliedEngine) return;
  try {
    set({ muted: !enabled, volume });
  } catch {
    // No Web Audio yet; the setting will be re-applied on the next cue.
  }
  appliedEngine = state;
}

// Foley resumes its context on the first cue it can, but WebKitGTK only grants
// audio inside a user gesture. Unlock once on the first interaction so cues
// triggered later by a turn or notification can sound.
let unlockInstalled = false;

function installSoundUnlock() {
  if (isTauriRuntime() || unlockInstalled || typeof window === "undefined")
    return;
  unlockInstalled = true;
  const once = () => {
    unlockAudio();
    window.removeEventListener("pointerdown", once, true);
    window.removeEventListener("keydown", once, true);
  };
  window.addEventListener("pointerdown", once, {
    capture: true,
    passive: true,
  });
  window.addEventListener("keydown", once, true);
}

/** Apply the stored mute/volume before the first cue. */
export function initSounds(): void {
  applySoundEngine();
  installSoundUnlock();
}

type ProjectSoundCue =
  "turnFinished" | "inputRequested" | "inboxUnseen" | "linkedActivity";


/** Cues that alert about work, as opposed to interface clicks. */
const NOTIFICATION_CUES = new Set<SoundCue>([
  "turnFinished",
  "inputRequested",
  "inboxUnseen",
  "linkedActivity",
  "updateAvailable",
]);

/**
 * A user-triggered sample may bypass the policy that suppresses real alerts:
 * Notifications, secondary windows, project preferences and cue bursts. The
 * Sounds switch and the chosen volume still apply, so a disabled or muted
 * sound setting keeps the preview silent.
 */
export type PlayCueOptions = { preview?: boolean };

function isCueOptions(
  value: NotificationSubject | PlayCueOptions | undefined,
): value is PlayCueOptions {
  return (
    typeof value === "object" && value !== null && "preview" in value
  );
}

/** Project cues require their subject so new sources cannot bypass project policy. */
export function playCue(cue: SoundCue, options?: PlayCueOptions): boolean;
export function playCue(
  cue: ProjectSoundCue,
  subject: NotificationSubject,
  options?: PlayCueOptions,
): boolean;
export function playCue(
  cue: SoundCue,
  subjectOrOptions?: NotificationSubject | PlayCueOptions,
  options?: PlayCueOptions,
): boolean {
  // A cue can arrive from an external event or an older build; an unknown id
  // must be ignored rather than taking down the action that triggered it.
  const definition = CUES[cue];
  if (!definition) return false;
  const preview =
    options?.preview === true ||
    (isCueOptions(subjectOrOptions) && subjectOrOptions.preview === true);
  const subject = isCueOptions(subjectOrOptions) ? undefined : subjectOrOptions;
  if (!loadSoundsEnabled()) return false;
  if (!preview) {
    if (NOTIFICATION_CUES.has(cue) && !loadNotificationsEnabled()) return false;
    // One alert per event across the app: secondary windows never double-chime.
    if (NOTIFICATION_CUES.has(cue) && !isPrimarySoundWindow()) return true;
    if (subject && !allowsProjectNotification(subject)) return false;
    if (subject?.occurredAt !== undefined) {
      if (subject.occurredAt < (readNumber(ENABLED_AT_KEY) ?? 0)) return false;
    }
  }
  applySoundEngine();
  const now = Date.now();
  const projectId = subject?.projectId ?? "local";
  const family = lastFamilyCue.get(cue);
  // A burst of finished turns or approvals from different projects is one
  // alert for the user. Same-project events keep the per-session cues (and
  // the older anti-stack softening), which existing consumers rely on.
  // A manual preview must always be heard, so it skips both suppressions.
  if (!preview) {
    if (
      family &&
      family.projectId !== projectId &&
      now - family.at < COALESCE_WINDOW_MS &&
      subject?.occurredAt !== undefined &&
      (cue === "turnFinished" || cue === "inputRequested")
    )
      return true;
    lastFamilyCue.set(cue, { at: now, projectId });
  }
  const stackScale =
    preview || now - lastCueAt >= STACK_WINDOW_MS ? 1 : STACK_SCALE;
  if (!preview) lastCueAt = now;
  const trim = (definition.trim ?? 1) * stackScale;
  const volume = loadSoundsVolume() / 100;
  // Foley applies the mix through set(); the native path takes it per cue
  // because the Rust mixer has no global volume state. Zero is mute without
  // turning off the switch, so no cue is dispatched at all.
  if (volume > 0) {
    if (!playNative(cue, trim * volume)) playCues(definition, trim);
  }
  return true;
}

let announcedUpdate: string | undefined;
const announcedLinkedActivities = new Set<string>();

/** Bound the dedupe map; entries never match again once updatedAt moves on. */
const MAX_ANNOUNCED_ACTIVITIES = 100;

/** Remember each session's activity across notice unmounts when switching tabs. */
export function announceLinkedActivity(
  sessionId: string,
  card: LinkedWorkItemUpdateCard | undefined,
): void {
  if (!card || card.status !== "ready") return;
  const key = JSON.stringify([
    sessionId,
    card.kind,
    card.repo.toLowerCase(),
    card.number,
    card.updatedAt,
  ]);
  if (announcedLinkedActivities.has(key)) return;
  if (announcedLinkedActivities.size >= MAX_ANNOUNCED_ACTIVITIES) {
    const oldest = announcedLinkedActivities.values().next().value;
    if (oldest !== undefined) announcedLinkedActivities.delete(oldest);
  }
  announcedLinkedActivities.add(key);
  playCue("linkedActivity", {
    projectId: inboxNotificationProject({ ...card, provider: "github" }).id,
    category: card.kind === "pr" ? "pullRequests" : "issues",
    occurredAt: card.updatedAt,
  });
}

/** One cue per available version, including a later probe of the same build. */
export function announceUpdateAvailable(version: string | null): void {
  if (!version) {
    announcedUpdate = undefined;
    return;
  }
  if (announcedUpdate === version) return;
  announcedUpdate = version;
  playCue("updateAvailable");
}

/** Test helper: forget which notification cues already fired. */
export function resetSoundCues(): void {
  announcedUpdate = undefined;
  announcedLinkedActivities.clear();
  appliedEngine = undefined;
  lastCueAt = 0;
  lastFamilyCue.clear();
}
