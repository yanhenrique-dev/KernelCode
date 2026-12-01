import { memo } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Undo2,
} from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { basename } from "../../../platform/tauri/fs";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { DIFF_FILE_HEADER_PX } from "../model/unifiedDiffDocument";
import type { UnifiedDiffFileModel } from "../model/unifiedDiffDocument";
import type { DiffActions } from "./unifiedDiffActions";
import { DiffCounts, IconButton } from "./UnifiedDiffChrome";

export const FileHeader = memo(function FileHeader({
  file,
  expanded,
  busy,
  actions,
  stageable,
  discardable,
  sticky = false,
}: {
  file: UnifiedDiffFileModel;
  expanded: boolean;
  busy: boolean;
  actions: DiffActions;
  stageable: boolean;
  discardable: boolean;
  sticky?: boolean;
}) {
  const { t } = useLocale();
  const name = basename(file.path);
  const directory = file.label.endsWith(name)
    ? file.label.slice(0, -name.length).replace(/\/$/, "")
    : "";
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <div
      data-sticky-file={sticky ? file.id : undefined}
      className="diff-review-file-header"
      style={{ height: DIFF_FILE_HEADER_PX }}
    >
      <button
        type="button"
        aria-label={t(
          expanded
            ? "diff.view.collapse_file_aria"
            : "diff.view.expand_file_aria",
          { name: file.label },
        )}
        aria-expanded={expanded}
        onClick={() => actions.toggle(file.id)}
        className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        title={file.label}
      >
        <Chevron className="size-3.5 shrink-0 text-content/40" />
        <FileTypeIcon name={name} isDir={false} size={15} />
        <span className="min-w-0 truncate text-[12px] font-medium text-content/90">
          {directory ? name : file.label}
        </span>
        {directory ? (
          <span className="min-w-0 truncate text-[11px] font-normal text-content/40">
            {directory}
          </span>
        ) : null}
      </button>
      <DiffCounts additions={file.additions} deletions={file.deletions} />
      {file.canDiscard && discardable ? (
        <IconButton
          title={t("diff.view.discard_file")}
          disabled={busy}
          onClick={() => actions.discard(file.id)}
        >
          <Undo2 className="size-3.5" />
        </IconButton>
      ) : null}
      {file.canStage && stageable ? (
        <IconButton
          title={t("diff.view.stage_file")}
          disabled={busy}
          onClick={() => actions.stage(file.id)}
        >
          <Check className="size-3.5" />
        </IconButton>
      ) : null}
    </div>
  );
});
