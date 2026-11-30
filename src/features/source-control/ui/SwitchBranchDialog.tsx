import { showError } from "../../../shared/lib/dialogs";
import { useLocale } from "../../../shared/lib/locale";
import { Loader, WandSparkles, X } from "../../../shared/ui/icons";
import { useEffect, useRef, useState } from "react";
import { generateCommitMessage } from "../../../integrations/harness";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
  modalButtonSecondary,
} from "../../../shared/ui/Modal";
import { MOD } from "../../../platform/tauri/platform";

type Busy = "stash" | "commit" | null;

type Props = {
  cwd: string;
  branch: string;
  creating?: boolean;
  busy: Busy;
  error?: string | null;
  onStash: () => void;
  onCommit: (message: string) => void;
  onCancel: () => void;
};

export function SwitchBranchDialog({
  cwd,
  branch,
  creating = false,
  busy,
  error,
  onStash,
  onCommit,
  onCancel,
}: Props) {
  const { t } = useLocale();
  const [message, setMessage] = useState("");
  const [generating, setGenerating] = useState(false);
  const generateAbortRef = useRef<AbortController | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const trimmed = message.trim();
  const canCommit = trimmed.length > 0 && !busy && !generating;

  useEffect(() => {
    messageRef.current?.focus();
  }, []);

  useEffect(
    () => () => {
      if (generateAbortRef.current) {
        generateAbortRef.current.abort();
        generateAbortRef.current = null;
        setGenerating(false);
      }
    },
    [cwd],
  );

  useEffect(() => {
    const el = messageRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [message]);

  const generate = async () => {
    if (busy || generating || generateAbortRef.current) return;
    const controller = new AbortController();
    generateAbortRef.current = controller;
    setGenerating(true);
    try {
      const generated = await generateCommitMessage(
        cwd,
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) setMessage(generated);
    } catch (err) {
      if (!controller.signal.aborted) {
        void showError(err);
      }
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
        setGenerating(false);
        messageRef.current?.focus();
      }
    }
  };

  const cancelGenerate = () => {
    generateAbortRef.current?.abort();
    generateAbortRef.current = null;
    setGenerating(false);
    messageRef.current?.focus();
  };

  return (
    <Modal
      title={t("dialog.switch_branch.title")}
      size="sm"
      onClose={() => {
        if (!busy && !generating) onCancel();
      }}
    >
      <ModalBody>
        <p className="text-[12px] leading-snug text-content/55">
          {creating
            ? t("dialog.switch_branch.creating_body", { branch })
            : t("dialog.switch_branch.switching_body", { branch })}
        </p>

        <div className="relative">
          <textarea
            ref={messageRef}
            rows={1}
            value={message}
            placeholder={t("dialog.switch_branch.message_placeholder", {
              mod: MOD,
            })}
            disabled={Boolean(busy) || generating}
            aria-label={t("dialog.switch_branch.message_label")}
            className="max-h-40 w-full resize-none overflow-y-auto rounded-md border border-content/10 bg-background-base py-1.5 pr-8 pl-2.5 text-[13px] leading-5 text-content outline-none placeholder:text-content/35 focus:border-content/25 disabled:opacity-40"
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => {
              if (
                (event.metaKey || event.ctrlKey) &&
                event.key === "Enter" &&
                canCommit
              ) {
                event.preventDefault();
                onCommit(trimmed);
              }
            }}
          />
          <button
            type="button"
            title={
              generating
                ? t("git.commit.cancel_generate")
                : t("dialog.switch_branch.generate")
            }
            aria-label={
              generating
                ? t("git.commit.cancel_generate")
                : t("dialog.switch_branch.generate")
            }
            disabled={Boolean(busy)}
            onClick={() => (generating ? cancelGenerate() : void generate())}
            className="group absolute top-1 right-1 grid size-6 place-items-center rounded-md bg-content/10 text-content hover:bg-content/20 hover:text-content disabled:opacity-40"
          >
            {generating ? (
              <>
                <Loader
                  className="size-3.5 animate-spin motion-reduce:animate-none group-hover:hidden group-focus-visible:hidden"
                  strokeWidth={1.75}
                />
                <X
                  className="hidden size-3.5 group-hover:block group-focus-visible:block"
                  strokeWidth={1.75}
                />
              </>
            ) : (
              <WandSparkles className="size-3.5" strokeWidth={1} />
            )}
          </button>
        </div>

        {error ? <ModalError>{error}</ModalError> : null}
      </ModalBody>
      <ModalFooter>
        <button
          type="button"
          disabled={Boolean(busy) || generating}
          onClick={onCancel}
          className={modalButtonGhost}
        >
          {t("settings.worktrees.cancel")}
        </button>
        <button
          type="button"
          disabled={!canCommit}
          onClick={() => onCommit(trimmed)}
          className={modalButtonSecondary}
        >
          {busy === "commit" ? (
            <Loader className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
          ) : null}
          {t("dialog.switch_branch.commit_switch")}
        </button>
        <button
          type="button"
          disabled={Boolean(busy) || generating}
          onClick={onStash}
          className={modalButtonPrimary}
        >
          {busy === "stash" ? (
            <Loader className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
          ) : null}
          {t("dialog.switch_branch.stash_switch")}
        </button>
      </ModalFooter>
    </Modal>
  );
}
