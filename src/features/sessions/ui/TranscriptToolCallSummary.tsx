import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { formatInteger } from "../../../shared/lib/numbers";
import { useEditDiffCounts } from "../../settings/model/displayPrefs";
import { ToolDiffPreview } from "./ToolDiffPreview";
import type { ToolPreview } from "../model/session";
import {
  resolveToolCallDisplay,
  type ToolCallState,
} from "../model/transcriptActivity";

const ACTION_LABEL_KEYS: Record<string, LocaleKey> = {
  Read: "transcript.verb.read",
  Write: "transcript.verb.write",
  Edit: "transcript.verb.edit",
  List: "transcript.verb.list",
  Find: "transcript.verb.find",
  Skill: "transcript.verb.skill",
};

/** A provider-supplied action may be a prototype key such as `__proto__`. */
function actionLabelKey(action: string | undefined): LocaleKey | undefined {
  if (action === undefined) return undefined;
  return Object.hasOwn(ACTION_LABEL_KEYS, action)
    ? ACTION_LABEL_KEYS[action]
    : undefined;
}

export function ToolCallSummary({
  label,
  preview,
  cwd,
  onOpenFile,
  onOpenDiff,
  interactive = true,
  chip = false,
  failed = false,
  status = "accepted",
  actionLabel,
  commandTarget,
}: {
  label: string;
  /** Overrides the parsed verb; the target keeps coming from the label. */
  actionLabel?: string;
  /** A command target for a row whose label has no file verb (shell rows). */
  commandTarget?: string;
  preview?: ToolPreview;
  cwd?: string;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  interactive?: boolean;
  /** Sets the file off in a chip, for rows that lean on a rail for structure. */
  chip?: boolean;
  failed?: boolean;
  status?: ToolCallState;
}) {
  const { t } = useLocale();
  const display = resolveToolCallDisplay(label, preview, cwd);
  const { fileName, filePath, previewMatchesFile } = display;
  const action = actionLabel ?? display.action;
  const actionKey = actionLabelKey(action);
  const target = commandTarget ?? display.target;
  const isFile = commandTarget ? false : display.isFile;
  if (!action) {
    return (
      <span
        className={`min-w-0 flex-1 truncate font-mono text-[13px] ${
          failed ? "text-red-400" : chip ? "text-content/65" : "text-content/80"
        }`}
        title={label}
      >
        {label}
      </span>
    );
  }
  if (!target) {
    return (
      <span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]">
        <span
          className={`min-w-0 truncate font-sans text-sm ${failed ? "text-red-400" : "text-content/50"}`}
        >
          {actionKey ? t(actionKey) : action}
        </span>
      </span>
    );
  }
  const openFile =
    display.action === "Edit" || display.action === "Write"
      ? (onOpenDiff ?? onOpenFile)
      : onOpenFile;
  const canOpen = interactive && !!openFile && !!filePath;
  const canPreview =
    interactive &&
    preview?.kind === "write" &&
    previewMatchesFile &&
    (preview.contentOnly ||
      preview.lines?.some((line) => line.kind !== "context"));
  const actionTone = failed ? "text-red-400" : "text-content/50";
  const targetTone = failed
    ? "text-red-400"
    : chip
      ? "text-content/70"
      : "text-content/85";

  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]">
      <span className={`shrink-0 font-sans text-sm ${actionTone}`}>
        {actionKey ? t(actionKey) : action}
      </span>
      {isFile ? (
        canPreview ? (
          <ToolDiffPreview
            preview={preview}
            label={target}
            status={status}
            cwd={cwd}
            onOpen={openFile && filePath ? () => openFile(filePath) : undefined}
            onOpenFile={onOpenFile}
            className={`-my-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:text-sky-300 ${
              chip
                ? `max-w-full bg-content/6 hover:bg-content/10 ${targetTone}`
                : `flex-1 hover:bg-content/6 ${targetTone}`
            }`}
          >
            <FileTypeIcon name={fileName} isDir={false} />
            <span className="min-w-0 truncate">{target}</span>
            <EditLineCounts preview={previewMatchesFile ? preview : undefined} />
          </ToolDiffPreview>
        ) : canOpen ? (
          <button
            type="button"
            className={`-my-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:text-sky-300 ${
              chip
                ? `max-w-full bg-content/6 hover:bg-content/10 ${targetTone}`
                : `flex-1 hover:underline ${targetTone}`
            }`}
            title={target}
            onClick={(event) => {
              event.stopPropagation();
              openFile?.(filePath);
            }}
          >
            <FileTypeIcon name={fileName} isDir={display.action === "List"} />
            <span className="min-w-0 truncate">{target}</span>
            <EditLineCounts preview={previewMatchesFile ? preview : undefined} />
          </button>
        ) : (
          <span
            className={`flex min-w-0 items-center gap-1 rounded px-1 ${
              chip
                ? `max-w-full bg-content/6 ${targetTone}`
                : `flex-1 ${targetTone}`
            }`}
            title={target}
          >
            <FileTypeIcon name={fileName} isDir={display.action === "List"} />
            <span className="min-w-0 truncate">{target}</span>
            <EditLineCounts preview={previewMatchesFile ? preview : undefined} />
          </span>
        )
      ) : (
        <span
          className={`flex min-w-0 flex-1 items-center gap-1.5 pl-1 ${targetTone}`}
          title={target}
        >
          <span className="min-w-0 truncate">{target}</span>
        </span>
      )}
    </span>
  );
}

/**
 * How much an edit moved, next to the file it moved. The hover card has shown
 * these counts all along; keeping them in the row is what makes a long run of
 * edits readable without opening each one.
 */
function EditLineCounts({ preview }: { preview?: ToolPreview }) {
  const show = useEditDiffCounts();
  if (!show || preview?.kind !== "write") return null;
  const added = preview.additions ?? 0;
  const removed = preview.deletions ?? 0;
  if (added === 0 && removed === 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 font-sans text-[10.5px] font-semibold tabular-nums">
      {added > 0 ? (
        <span className="text-diff-add-fg">+{formatInteger(added)}</span>
      ) : null}
      {removed > 0 ? (
        <span className="text-diff-del-fg">-{formatInteger(removed)}</span>
      ) : null}
    </span>
  );
}
