import { useState, type FormEvent } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
} from "../../../shared/ui/Modal";
import type { LinkedWorkItem } from "../model/session";
import { parseGithubWorkItemUrl } from "../data/sessionWorkItem";

export function LinkSessionWorkItemDialog({
  initial,
  sessionTitle,
  onSave,
  onClose,
}: {
  initial?: LinkedWorkItem;
  sessionTitle: string;
  onSave: (item: LinkedWorkItem | undefined) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [url, setUrl] = useState(initial?.url ?? "");
  const [error, setError] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const item = parseGithubWorkItemUrl(url.trim());
    if (!item) {
      setError(t("link.invalid"));
      return;
    }
    onSave(item);
  };

  return (
    <Modal
      title={initial ? t("link.edit_title") : t("link.title")}
      description={sessionTitle}
      size="sm"
      onClose={onClose}
    >
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody>
          <label className="flex flex-col gap-1.5 text-[12px]">
            <span className="font-medium text-content/80">
              {t("link.url_label")}
            </span>
            <input
              autoFocus
              type="url"
              value={url}
              aria-label={t("link.url_aria")}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "linked-work-item-error" : undefined}
              placeholder="https://github.com/owner/repo/pull/123"
              onChange={(event) => {
                setUrl(event.target.value);
                if (error) setError("");
              }}
              className={`h-9 rounded-md border bg-background-base px-2.5 text-[13px] text-content outline-none placeholder:text-content/30 focus:border-content/30 ${
                error ? "border-red-400/60" : "border-content/10"
              }`}
            />
            {error ? (
              <ModalError>{error}</ModalError>
            ) : (
              <span className="text-[11px] text-content/45">
                {t("link.hint")}
              </span>
            )}
          </label>
        </ModalBody>
        <ModalFooter className="gap-2">
          {initial ? (
            <button
              type="button"
              onClick={() => onSave(undefined)}
              className="mr-auto rounded-md px-3 py-1.5 text-[12px] text-red-400 hover:bg-red-500/10 active:scale-[0.97]"
            >
              {t("link.remove")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className={modalButtonGhost}
          >
            {t("settings.worktrees.cancel")}
          </button>
          <button type="submit" className={modalButtonPrimary}>
            {initial ? t("link.update") : t("link.add")}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
