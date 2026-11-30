import { Copy, ExternalLink, FolderOpen, X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import {
  copyDeliverablePath,
  openDeliverable,
  revealDeliverable,
} from "../data/deliverableActions";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import type { DeliverableFile } from "../model/deliverables";

/**
 * One file the user pinned as an output of the turn: what it is, where it
 * lives, and the three things you do with a deliverable — open it, show it in
 * the folder, or copy its path.
 */
export function DeliverableCard({
  file,
  onRemove,
}: {
  file: DeliverableFile;
  onRemove?: (path: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div
      data-deliverable={file.path}
      className="flex min-w-0 items-center gap-2.5 rounded-xl border border-content/10 px-3 py-2"
    >
      <FileTypeIcon name={file.name} isDir={false} size={18} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-medium text-content/80">
          {file.name}
        </div>
        <div
          title={file.path}
          className="truncate font-mono text-[11px] text-content/40"
        >
          {file.path}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          title={t("deliverable.open")}
          aria-label={t("deliverable.open")}
          onClick={() => openDeliverable(file.path)}
          className="grid size-7 place-items-center rounded-md text-content/45 hover:bg-content/8 hover:text-content"
        >
          <ExternalLink aria-hidden className="size-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          title={t("deliverable.reveal")}
          aria-label={t("deliverable.reveal")}
          onClick={() => revealDeliverable(file.path)}
          className="grid size-7 place-items-center rounded-md text-content/45 hover:bg-content/8 hover:text-content"
        >
          <FolderOpen aria-hidden className="size-4" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          title={t("deliverable.copy_path")}
          aria-label={t("deliverable.copy_path")}
          onClick={() => copyDeliverablePath(file.path)}
          className="grid size-7 place-items-center rounded-md text-content/45 hover:bg-content/8 hover:text-content"
        >
          <Copy aria-hidden className="size-4" strokeWidth={1.75} />
        </button>
        {onRemove ? (
          <button
            type="button"
            title={t("deliverable.remove")}
            aria-label={t("deliverable.remove")}
            onClick={() => onRemove(file.path)}
            className="grid size-7 place-items-center rounded-md text-content/45 hover:bg-content/8 hover:text-content"
          >
            <X aria-hidden className="size-4" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
