import {
  displayPath,
  pathKey,
  resolveWorkspacePath,
} from "../../../shared/lib/paths";
import type { ToolPreview } from "./session";
import { editVerb } from "./transcriptToolActivity";

export type ToolCallDisplay = {
  action?: string;
  target?: string;
  fileName: string;
  filePath?: string;
  isFile: boolean;
  /**
   * False when a write preview's own path resolves to a different file than
   * `filePath` - the label showed one file, but the preview would diff
   * another. A row like this must fall back to the plain file control rather
   * than a diff for the wrong file.
   */
  previewMatchesFile: boolean;
};

/**
 * Parses a tool call row's label into the action/target shown on screen, and
 * resolves the file path a click should open. The opened path is always
 * derived from `target` (what the user reads), never from `preview.path` on
 * its own - those two can disagree (e.g. two files sharing a SKILL.md name,
 * one under the project and one under a provider's own skills folder), and
 * opening a path the label never showed is confusing at best.
 */
export function resolveToolCallDisplay(
  label: string,
  preview: ToolPreview | undefined,
  cwd: string | undefined,
): ToolCallDisplay {
  const parts = label.match(/^(Read|Find|Skill|List|Edit|Write)\s+(.+)$/);
  const labelVerb = parts?.[1];
  const labelTarget = parts?.[2];
  // A write preview carries the path itself, so edits get the same verb + file
  // chip as reads rather than falling through to a raw label.
  const writeTarget =
    preview?.kind === "write"
      ? preview.path
        ? displayPath(preview.path, cwd)
        : preview.fileName
      : undefined;
  const isFileVerb = (verb: string | undefined) =>
    verb === "Read" || verb === "List" || verb === "Edit" || verb === "Write";
  // A file-verb's captured target is only trustworthy as a path when it
  // looks like one. Harnesses sometimes phrase these in plain English (e.g.
  // "Edit dependency versions"), and treating that phrase itself as a
  // filename both fails to resolve and shoulders out a real path the write
  // preview already has.
  const trustedLabelTarget =
    labelTarget &&
    (!isFileVerb(labelVerb) || !!resolveWorkspacePath(labelTarget, cwd))
      ? labelTarget
      : undefined;
  const action =
    labelVerb ??
    (writeTarget ? editVerb(label) : undefined) ??
    (/^read$/i.test(label.trim()) && (preview?.path || preview?.fileName)
      ? "Read"
      : /^find$/i.test(label.trim()) && preview?.query
        ? "Find"
        : /^list$/i.test(label.trim()) && (preview?.path || preview?.fileName)
          ? "List"
          : /^skill$/i.test(label.trim())
            ? "Skill"
            : undefined);
  const target =
    trustedLabelTarget ??
    writeTarget ??
    (action === "Read" ||
    action === "List" ||
    action === "Edit" ||
    action === "Write"
      ? preview?.path
        ? displayPath(preview.path, cwd)
        : preview?.fileName
      : action === "Find"
        ? preview?.query
        : undefined);
  if (!action || !target) {
    return { fileName: "file", isFile: false, previewMatchesFile: true };
  }
  const isFile = action !== "Find" && action !== "Skill";
  const fileName =
    preview?.fileName ||
    target
      .replace(/[/\\]+$/, "")
      .split(/[/\\]/)
      .filter(Boolean)
      .pop() ||
    "file";
  // Resolve from `target`, not `preview.path`, so the file that opens always
  // matches the path the row displays.
  const filePath = resolveWorkspacePath(target, cwd);
  // A write preview's own path can still disagree with `target` (e.g. two
  // files sharing a SKILL.md name). When it does, the preview would render a
  // diff for a file other than the one the row opens, so callers must not
  // show it as this row's diff.
  const writePreviewPath =
    preview?.kind === "write" && preview.path ? preview.path : undefined;
  const previewPath = writePreviewPath
    ? resolveWorkspacePath(displayPath(writePreviewPath, cwd), cwd)
    : undefined;
  // A write preview with a path that failed to resolve, or a target that
  // failed to resolve, is not a confirmed match - it is unknown, and an
  // unknown match must not render as if it were one. Only "no write preview
  // path at all" defaults to true, since there is then nothing to disagree.
  const previewMatchesFile = !writePreviewPath
    ? true
    : !!previewPath && !!filePath && pathKey(previewPath) === pathKey(filePath);
  return { action, target, fileName, filePath, isFile, previewMatchesFile };
}
