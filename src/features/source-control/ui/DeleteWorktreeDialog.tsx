import {
  useState,
  type ComponentType,
  type FormEvent,
  type ReactNode,
} from "react";
import { Switch } from "../../../shared/ui/Switch";
import { prettyCwd } from "../../../shared/lib/paths";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { type Worktree } from "../model/worktrees";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
} from "../../../shared/ui/Modal";
import {
  CircleAlert,
  CloudUpload,
  FileDiff,
  Folder,
  GitBranch,
  Loader,
  MessageSquare,
} from "../../../shared/ui/icons";

const TONE = {
  danger: "text-red-400",
  warn: "text-amber-400",
  muted: "text-content/35",
};

function Consequence({
  icon: Icon,
  tone = "muted",
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  tone?: keyof typeof TONE;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon className={`mt-px size-3.5 shrink-0 ${TONE[tone]}`} />
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

export function DeleteWorktreeDialog({
  cwd,
  tree,
  sessionCount = 0,
  onRemove,
  onClose,
  onDeleted,
}: {
  cwd: string;
  tree: Worktree;
  sessionCount?: number;
  onRemove: (
    cwd: string,
    path: string,
    force: boolean,
    deleteSessions: boolean,
  ) => Promise<void>;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [deleteSessions, setDeleteSessions] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      // Confirmation covers the complete destructive action, including any
      // local changes that appeared after the last status refresh.
      await onRemove(cwd, tree.path, true, deleteSessions);
      onDeleted();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t("settings.worktrees.delete_title_confirm")}
      size="sm"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={(e) => void submit(e)}>
        <ModalBody className="text-[13px] leading-[1.5]">
          <p className="text-content/75">
            {t("settings.worktrees.delete_body")}
          </p>
        <div className="rounded-lg border border-content/10 bg-content/5 p-3">
          <p className="flex items-start gap-2.5 text-[12px] text-content/55">
            <Folder className="mt-px size-3.5 shrink-0 text-content/35" />
            <span className="min-w-0 flex-1 break-all font-mono">
              {prettyCwd(tree.path)}
            </span>
          </p>
          <ul className="mt-2.5 flex flex-col gap-2 border-t border-content/8 pt-2.5 text-[12.5px] text-content/75">
            {sessionCount > 0 && (
              <Consequence
                icon={MessageSquare}
                tone={deleteSessions ? "danger" : "muted"}
              >
                {t(
                  ("settings.worktrees.sessions_using_" +
                    (sessionCount === 1 ? "one" : "other")) as LocaleKey,
                  { count: sessionCount },
                )}{" "}
                {deleteSessions
                  ? t("settings.worktrees.sessions_deleted")
                  : t("settings.worktrees.sessions_kept")}
              </Consequence>
            )}
            {tree.dirty && (
              <Consequence icon={FileDiff} tone="warn">
                {t("settings.worktrees.dirty_discarded")}
              </Consequence>
            )}
            {tree.dirty == null && (
              <Consequence icon={CircleAlert} tone="warn">
                {t("settings.worktrees.unchecked_discarded")}
              </Consequence>
            )}
            <Consequence icon={GitBranch}>
              {tree.branch ? (
                <>
                  {t("settings.worktrees.branch_kept_prefix")}{" "}
                  <span className="font-medium text-content">
                    {tree.branch}
                  </span>{" "}
                  {t("settings.worktrees.branch_kept")}
                </>
              ) : (
                t("settings.worktrees.branch_kept_bare")
              )}
            </Consequence>
            {!!tree.unpushed && (
              <Consequence icon={CloudUpload}>
                {t(
                  ("settings.worktrees.unpushed_" +
                    (tree.unpushed === 1 ? "one" : "other")) as LocaleKey,
                  { count: tree.unpushed },
                )}
              </Consequence>
            )}
          </ul>
        </div>
        {sessionCount > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-content/10 p-3">
            <span
              id="delete-worktree-sessions-label"
              className="text-[12.5px] text-content/75"
            >
              {t("settings.worktrees.delete_sessions_label")}
            </span>
            <Switch
              labelledBy="delete-worktree-sessions-label"
              on={deleteSessions}
              onChange={setDeleteSessions}
              disabled={busy}
              tone="danger"
            />
          </div>
        )}
        {error ? <ModalError>{error}</ModalError> : null}
        </ModalBody>
        <ModalFooter>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={modalButtonGhost}
          >
            {t("settings.common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className={modalButtonDanger}
          >
            {busy && <Loader className="size-3.5 animate-spin motion-reduce:animate-none" />}
            {sessionCount && deleteSessions
              ? t(
                  ("settings.worktrees.delete_with_" +
                    (sessionCount === 1 ? "session" : "sessions")) as LocaleKey,
                )
              : t("settings.worktrees.delete_title")}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
