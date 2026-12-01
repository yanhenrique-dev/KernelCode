import { useLocale } from "../../../shared/lib/locale";
import { Folder, FolderTree } from "../../../shared/ui/icons";

/** A started conversation owns its working copy; only its branch stays mutable. */
export function WorkspaceIdentity({ worktree }: { worktree: boolean }) {
  const { t } = useLocale();
  const Icon = worktree ? FolderTree : Folder;
  const label = worktree ? t("ws.worktree") : t("ws.current");
  return (
    <div
      title={t("ws.identity_title", { label })}
      aria-label={t("ws.identity_label", { label })}
      className="-ml-1.5 flex h-6 min-w-0 shrink-0 items-center gap-1.5 px-1.5 text-[12px] text-content/55 opacity-40"
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </div>
  );
}
