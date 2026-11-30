import { useSyncExternalStore } from "react";
import {
  runUpdateFlow,
  type UpdaterSnapshot,
} from "../data/updater";

/**
 * One in-app result dialog for manual update checks. The updater data layer
 * never touches the OS dialog; menu actions and shortcuts publish their
 * snapshot here and the overlay host renders it.
 */
let snapshot: UpdaterSnapshot | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return snapshot;
}

export function openUpdateDialog(next: UpdaterSnapshot): void {
  snapshot = next;
  emit();
}

/** Progress and failures from an install started in the dialog. */
export function setUpdateDialog(next: UpdaterSnapshot): void {
  if (!snapshot) return;
  snapshot = next;
  emit();
}

export function closeUpdateDialog(): void {
  if (!snapshot) return;
  snapshot = null;
  emit();
}

/** Start a manual check with an in-app result, including its progress. */
export function checkForUpdatesInApp(): void {
  openUpdateDialog({ phase: "checking", currentVersion: "…" });
  void runUpdateFlow(true, setUpdateDialog)
    .then(setUpdateDialog)
    .catch((error: unknown) => {
      setUpdateDialog({
        phase: "error",
        currentVersion: "…",
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

export function useUpdateDialog(): UpdaterSnapshot | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
