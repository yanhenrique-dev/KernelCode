import { isEditTool } from "../../integrations/harness/core/preview";
import type { HarnessEvent } from "../../integrations/harness";
import { invalidateProjectFiles } from "../../features/files/model/fileIndex";
import { notifyDirsChanged } from "../../features/files/model/fileTree";
import {
  invalidateWatchedFiles,
  nudgeWatchedFiles,
} from "../../features/files/model/fileWatch";
import {
  captureSessionCheckpoint,
  notifyReviewChanged,
  prepareSessionCheckpoint,
} from "../../features/sessions/model/checkpoint";
import { notifyGitChanged } from "../../platform/tauri/fs";
import { resolveWorkspacePath } from "../../shared/lib/paths";

/** Keep checkpoints in step with edit tools as their events arrive. */
export function trackSessionEdits(
  sessionId: string,
  cwd: string,
  event: HarnessEvent,
): void {
  if (event.type !== "tool.started" && event.type !== "tool.updated") return;
  if (!isEditTool(event.kind, event.title, event.preview)) return;
  const paths = [
    ...new Set([
      ...(event.paths ?? []),
      ...(event.preview?.path ? [event.preview.path] : []),
    ]),
  ];
  if (paths.length === 0 || cwd === "~") return;
  const completed =
    event.type === "tool.updated" &&
    (event.status === "completed" || event.status === "success");
  if (!completed) {
    void prepareSessionCheckpoint(sessionId, cwd, paths).catch(() => undefined);
    return;
  }
  void captureSessionCheckpoint(sessionId, cwd, paths)
    .catch(() => undefined)
    .then(() => notifyReviewChanged(sessionId));
}

export function nudgeWorkspace(cwd?: string): void {
  invalidateProjectFiles(cwd);
  notifyDirsChanged();
}

/** Reload open editors and source control after tools touch the checkout. */
export function nudgeOpenEditors(event: HarnessEvent, cwd: string): void {
  if (event.type !== "tool.updated") return;
  const completed = event.status === "completed" || event.status === "success";

  const kind = event.kind?.trim().toLowerCase();
  if (kind === "execute" || event.preview?.kind === "shell") {
    if (!completed) return;
    nudgeWatchedFiles();
    window.setTimeout(() => nudgeWatchedFiles(), 150);
    notifyGitChanged();
    nudgeWorkspace(cwd);
    window.setTimeout(() => nudgeWorkspace(cwd), 150);
    return;
  }

  if (!isEditTool(event.kind, event.title, event.preview)) return;
  const resolved = [
    ...new Set(
      [
        ...(event.paths ?? []),
        ...(event.preview?.path ? [event.preview.path] : []),
      ].map((path) => resolveWorkspacePath(path, cwd) ?? path),
    ),
  ];
  if (completed) {
    // A successful edit is authoritative. Reload it even if a startup race or
    // coarse filesystem timestamp makes the mtime appear unchanged.
    invalidateWatchedFiles(resolved.length > 0 ? resolved : undefined);
  } else if (resolved.length > 0) {
    nudgeWatchedFiles(resolved);
  }
  if (completed) {
    window.setTimeout(
      () => nudgeWatchedFiles(resolved.length > 0 ? resolved : undefined),
      150,
    );
    notifyGitChanged();
    nudgeWorkspace(cwd);
  }
}
