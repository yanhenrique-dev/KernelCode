import { Plus } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { CreateBranchDialog } from "./CreateBranchDialog";
import { GitPickerTrigger } from "./GitPickerTrigger";
import { Popover } from "../../../shared/ui/Popover";
import { SwitchBranchDialog } from "./SwitchBranchDialog";
import { gitCommit, gitStageAll, gitStash } from "./BranchPickerGit";
import { useBranchPickerController } from "./BranchPickerController";
import { BranchPickerList } from "./BranchPickerList";
import {
  MENU_MAX_HEIGHT,
  MENU_MIN_HEIGHT,
  MENU_WIDTH,
  type Props,
} from "./BranchPickerModel";
import { BranchPickerSearch } from "./BranchPickerSearch";

export function BranchPicker({
  cwd,
  branch,
  enabled = true,
  worktree = false,
  initialOpen = false,
  onDismiss,
  onChange,
  onClose,
  onOpenChange,
  placementAnchor,
  popoverSide = "top",
}: Props) {
  const { t } = useLocale();
  const {
    open,
    setOpen,
    query,
    setQuery,
    active,
    setActive,
    busy,
    error,
    setError,
    creating,
    blocked,
    blockedError,
    blockedBusy,
    root,
    search,
    current,
    detached,
    inProject,
    branchesSettled,
    createRow,
    rows,
    dismiss,
    run,
    resolveBlocked,
    cancelCreating,
    cancelBlocked,
    pick,
    onSearchKey,
  } = useBranchPickerController({
    cwd,
    branch,
    enabled,
    initialOpen,
    onDismiss,
    onChange,
    onClose,
    onOpenChange,
  });

  // Always keep the control mounted so the composer's toolbar does not resize
  // when a folder isn't a git repo. The loading skeleton, "No repo" label, and
  // real branch all share the same icon + 12px line box.
  const awaitingBranch = inProject && !current && !branchesSettled;
  const missingGit = !current && !awaitingBranch;
  const label = current
    ? detached
      ? t("settings.worktrees.picker_detached", { ref: current })
      : current
    : t("settings.worktrees.picker_no_repo");
  const title = awaitingBranch
    ? t("picker.branch.loading")
    : missingGit
      ? t("picker.branch.no_git")
      : label;
  const interactive = enabled && !awaitingBranch && !missingGit;

  return (
    <div ref={root} className="relative flex min-w-0 shrink">
      <GitPickerTrigger
        title={title}
        aria-label={
          awaitingBranch
            ? t("picker.branch.loading_aria")
            : missingGit
              ? t("picker.branch.no_git")
              : t("picker.branch.named", { name: label })
        }
        aria-expanded={missingGit ? undefined : open}
        aria-haspopup={missingGit ? undefined : "dialog"}
        disabled={!interactive}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!interactive || blocked) return;
          if (open) {
            dismiss(true);
            return;
          }
          setOpen(true);
        }}
        label={label}
        loading={awaitingBranch}
        worktree={worktree}
      />
      {blocked ? (
        <SwitchBranchDialog
          cwd={cwd}
          branch={blocked.name}
          creating={blocked.kind === "create"}
          busy={blockedBusy}
          error={blockedError}
          onStash={() => {
            void resolveBlocked("stash", () =>
              gitStash(cwd, t("git.branch.wip", { branch: blocked.name })),
            );
          }}
          onCommit={(message) => {
            void resolveBlocked("commit", async () => {
              await gitStageAll(cwd);
              await gitCommit(cwd, message);
            });
          }}
          onCancel={cancelBlocked}
        />
      ) : null}
      {creating ? (
        <CreateBranchDialog
          busy={busy}
          error={error}
          onCreate={(name) => {
            void run({ kind: "create", name }, "dialog");
          }}
          onCancel={cancelCreating}
        />
      ) : null}
      <Popover
        open={open}
        anchor={root}
        placementAnchor={placementAnchor}
        side={popoverSide}
        width={MENU_WIDTH}
        minHeight={MENU_MIN_HEIGHT}
        maxHeight={MENU_MAX_HEIGHT}
        onDismiss={(reason) => dismiss(reason === "escape")}
        role="dialog"
        aria-label={t("picker.branch.title")}
        data-branch-picker
        className="flex flex-col overflow-hidden"
      >
        <BranchPickerSearch
          inputRef={search}
          value={query}
          busy={busy}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setError(null);
          }}
          onKeyDown={onSearchKey}
        />
        <BranchPickerList
          rows={rows}
          active={active}
          busy={busy}
          emptyLabel={
            query.trim()
              ? t("settings.worktrees.no_branches")
              : t("picker.branch.no_branches")
          }
          onActive={setActive}
          onPick={pick}
        />
        {error ? (
          <p className="max-h-16 shrink-0 overflow-y-auto whitespace-pre-wrap border-t border-stroke px-2.5 py-2 text-[11px] leading-4 text-red-400/90">
            {error}
          </p>
        ) : null}
        {createRow ? (
          <div className="shrink-0 border-t border-stroke p-1 px-1.5">
            <button
              type="button"
              disabled={busy}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(createRow)}
              className="flex h-7.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-content/75 hover:bg-content/8 hover:text-content disabled:opacity-60"
            >
              <Plus className="size-4 shrink-0" strokeWidth={1.75} />
              <span className="min-w-0 truncate">
                {createRow.name
                  ? t("picker.branch.create_checkout", {
                      name: createRow.name,
                    })
                  : t("dialog.branch.title")}
              </span>
            </button>
          </div>
        ) : null}
      </Popover>
    </div>
  );
}
