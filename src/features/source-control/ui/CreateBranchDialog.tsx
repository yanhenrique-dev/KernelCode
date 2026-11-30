import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Loader } from "../../../shared/ui/icons";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
  modalInput,
} from "../../../shared/ui/Modal";

type Props = {
  busy: boolean;
  error?: string | null;
  onCreate: (name: string) => void;
  onCancel: () => void;
};

export function CreateBranchDialog({ busy, error, onCreate, onCancel }: Props) {
  const { t } = useLocale();
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const trimmed = name.trim();

  useEffect(() => {
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (error) input.current?.focus();
  }, [error]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmed || busy) return;
    onCreate(trimmed);
  };

  return (
    <Modal
      title={t("git.branch.new")}
      description={t("git.branch.desc")}
      size="sm"
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      <form className="flex flex-col" onSubmit={submit}>
        <ModalBody>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-content/70">
              {t("git.branch.name")}
            </span>
            <input
              ref={input}
              type="text"
              value={name}
              placeholder={t("git.branch.name_ph")}
              aria-label={t("git.branch.name")}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
              className={modalInput}
            />
          </label>

          {error ? <ModalError>{error}</ModalError> : null}
        </ModalBody>

        <ModalFooter>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={modalButtonGhost}
          >
            {t("settings.worktrees.cancel")}
          </button>
          <button
            type="submit"
            disabled={!trimmed || busy}
            className={modalButtonPrimary}
          >
            {busy ? (
              <Loader className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
            ) : null}
            {t("git.branch.create")}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
