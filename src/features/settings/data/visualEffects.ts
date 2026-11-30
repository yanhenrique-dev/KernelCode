/**
 * Global switch over budget-heavy painting: backdrop blurs, decorative
 * animations and a browser of transition effects. Auto prefers what the
 * process and OS can actually afford, so a host with compositing turned off
 * (or a reduced-motion system) gets the reduced set without touching the
 * theme.
 */
import { useSyncExternalStore } from "react";

import { loadPerformanceSnapshot } from "./performance";
import { readString, writeString } from "../../../shared/lib/storage";

const KEY = "kernelcode.visualEffects";
const KINDS = ["auto", "full", "reduced"] as const;
/** Fires when the resolved budget (the DOM attribute) changes. */
export const VISUAL_EFFECTS_RESOLVED_EVENT = "kernelcode:visualEffectsResolved";

export type VisualEffectsPreference = (typeof KINDS)[number];
export const VISUAL_EFFECTS_CHANGE_EVENT = "kernelcode:visualEffectsChange";

let hardwareAcceleration = true;
let primed = false;

function isKind(value: unknown): value is VisualEffectsPreference {
  return typeof value === "string" && KINDS.some((kind) => kind === value);
}

export function subscribeVisualEffects(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) onStoreChange();
  };
  window.addEventListener(VISUAL_EFFECTS_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(VISUAL_EFFECTS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function loadVisualEffectsPreference(): VisualEffectsPreference {
  const raw = readString(KEY);
  if (isKind(raw)) return raw;
  return "auto";
}

/** The value each `data-effects` attribute should hold right now. */
export function resolveVisualEffects(
  pref = loadVisualEffectsPreference(),
): "full" | "reduced" {
  if (pref === "auto") {
    return isMotionReduced() || !hardwareAcceleration ? "reduced" : "full";
  }
  return pref === "reduced" ? "reduced" : "full";
}

export function saveVisualEffectsPreference(pref: VisualEffectsPreference): void {
  writeString(KEY, pref);
  applyVisualEffects(pref);
  window.dispatchEvent(new CustomEvent(VISUAL_EFFECTS_CHANGE_EVENT, { detail: pref }));
}

function isMotionReduced(): boolean {
  return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Apply the system and account together; the attribute is a single name. */
export function applyVisualEffects(pref = loadVisualEffectsPreference()): void {
  const next = resolveVisualEffects(pref);
  const root = document.documentElement;
  if (root.dataset.effects === next) return;
  root.dataset.effects = next;
  // The attribute is what CSS reads and what the transcript uses to decide
  // whether per-word spans are worth their opacity work.
  window.dispatchEvent(new CustomEvent(VISUAL_EFFECTS_RESOLVED_EVENT));
}

function resolvedVisualEffects(): "full" | "reduced" {
  return document.documentElement.dataset.effects === "reduced"
    ? "reduced"
    : "full";
}

function subscribeResolvedVisualEffects(onStoreChange: () => void) {
  window.addEventListener(VISUAL_EFFECTS_RESOLVED_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(VISUAL_EFFECTS_RESOLVED_EVENT, onStoreChange);
}

/** The effects budget the shell is applying right now. */
export function useResolvedVisualEffects(): "full" | "reduced" {
  return useSyncExternalStore(
    subscribeResolvedVisualEffects,
    resolvedVisualEffects,
    () => "full",
  );
}

/**
 * WebKit compositing is a boot value, so the pending switch stays inert: the
 * attribute follows `boot.hardwareAcceleration` until the app relaunches.
 */
export function primeVisualEffects(): void {
  if (primed) return;
  primed = true;
  window
    .matchMedia?.("(prefers-reduced-motion: reduce)")
    ?.addEventListener?.("change", () => applyVisualEffects());
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === KEY) applyVisualEffects();
  });
  void loadPerformanceSnapshot()
    .then((snapshot) => {
      hardwareAcceleration = snapshot.boot.hardwareAcceleration;
      applyVisualEffects();
    })
    .catch(() => {
      /* the webview-only context may lack the ipc command */
    });
  applyVisualEffects();
}
