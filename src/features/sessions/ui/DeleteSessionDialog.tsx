import { useState } from "react";
import { prettyCwd } from "../../../shared/lib/paths";
import { Modal, ModalBody, ModalFooter, ModalTargetCard, modalButtonDanger, modalButtonGhost } from "../../../shared/ui/Modal";
import { useLocale } from "../../../shared/lib/locale";
import { LoaderCircle, Trash2 } from "../../../shared/ui/icons";

export type SessionDeleteError = {
  unreachable: boolean;
  missingBaseUrl?: boolean;
  detail: string;
};

export type SessionDeleteChoice = {
  deleteWorktree: boolean;
};

/**
 * Confirms a session delete before anything is touched. The confirm button
 * turns into a retry while an error is showing, because a provider that was
 * unreachable deleted nothing and the same choice can be sent again.
 */
export function DeleteSessionDialog({
  title,
  hasProvider,
  providerCanDelete = true,
  unusedWorktree,
  busy = false,
  error = null,
  onClose,
  onConfirm,
}: {
  title: string;
  /** False when the session was never sent to a provider. */
  hasProvider: boolean;
  /** False when the harness has no provider-side delete. */
  providerCanDelete?: boolean;
  unusedWorktree?: string;
  busy?: boolean;
  error?: SessionDeleteError | null;
  onClose: () => void;
  onConfirm: (choice: SessionDeleteChoice) => void;
}) {
  const { t } = useLocale();
  const [deleteWorktree, setDeleteWorktree] = useState(false);
  const friendly = error
    ? error.missingBaseUrl
      ? t("shell.delete_provider.not_connected")
      : error.unreachable
        ? t("shell.delete_provider.provider_down")
        : error.detail
    : "";
  const detail =
    error && error.unreachable && error.detail !== friendly
      ? error.detail
      : undefined;
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal
      title={t("shell.delete_provider.title")}
      size="sm"
      onClose={close}
    >
      <ModalBody>
        <ModalTargetCard
          icon={Trash2}
          label={t("shell.delete_provider.target_label")}
          value={title}
        />
        <p className="text-[12.5px] leading-[1.55] text-content/60">
          {t(
            !hasProvider
              ? "shell.delete_provider.body_no_provider_before"
              : providerCanDelete
                ? "shell.delete_provider.body_before"
                : "shell.delete_provider.body_local_only_before",
          )}{" "}
          <strong className="font-semibold text-content">
            {t("shell.delete_provider.irreversible")}
          </strong>
        </p>
        {unusedWorktree ? (
          <label className="flex items-start gap-2 text-[12.5px] text-content/70">
            <input
              type="checkbox"
              checked={deleteWorktree}
              disabled={busy}
              onChange={(event) => setDeleteWorktree(event.target.checked)}
              className="mt-0.5 accent-accent"
            />
            <span>
              {t("session.delete.delete_worktree")}
              <span className="mt-1 block break-all font-mono text-[11px] text-content/45">
                {prettyCwd(unusedWorktree)}
              </span>
              <span className="mt-1 block text-[11px] text-content/45">
                {t("session.delete.worktree_kept")}
              </span>
            </span>
          </label>
        ) : null}
        {error ? (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-md bg-red-500/10 px-3 py-2 text-[12px] text-red-400"
          >
            <p>{friendly}</p>
            {detail ? (
              <p className="break-words opacity-75">{detail}</p>
            ) : null}
          </div>
        ) : null}
      </ModalBody>
      <ModalFooter>
        <button
          type="button"
          onClick={close}
          disabled={busy}
          className={modalButtonGhost}
        >
          {t("settings.common.cancel")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onConfirm({ deleteWorktree })}
          className={modalButtonDanger}
        >
          {busy ? (
            <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
          ) : error ? (
            t("shell.delete_provider.retry")
          ) : (
            t("shell.delete_provider.confirm")
          )}
        </button>
      </ModalFooter>
    </Modal>
  );
}
