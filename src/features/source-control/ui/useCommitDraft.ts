import { useEffect, useRef, useState } from "react";
import { generateCommitMessage } from "../../../integrations/harness";
import { isRemoteProjectPath } from "../../projects/model/recents";
import type { HarnessId } from "../../sessions/model/session";
import { useLocale } from "../../../shared/lib/locale";
import { gitHeadMessage, MOD, type GitDiffIndex } from "./gitPanelPlatform";
import { reportGitError } from "./gitPanelSupport";

type AmendTarget = { branch: string | null; head: string | null };

export function useCommitDraft({
  cwd,
  enabled,
  textHarness,
  index,
  stagedCount,
  busy,
  setBusy,
}: {
  cwd: string;
  enabled: boolean;
  textHarness?: HarnessId;
  index: GitDiffIndex | null;
  stagedCount: number;
  busy: string | null;
  setBusy: (value: string | null) => void;
}) {
  const { t } = useLocale();
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const generateAbortRef = useRef<AbortController | null>(null);
  const [message, setMessage] = useState("");
  const [amendTarget, setAmendTarget] = useState<AmendTarget | null>(null);
  const amend = amendTarget !== null;
  const [menuOpen, setMenuOpen] = useState(false);

  const fileCount = index?.files.length ?? 0;
  const canGenerate = fileCount > 0 && !busy && !isRemoteProjectPath(cwd);
  const canCommit =
    (stagedCount > 0 || amend) && message.trim().length > 0 && !busy;
  const canEditMessage = !busy;
  const canOpenMenu = !!index?.branch && !busy;
  const messageLabel = amend
    ? t("git.commit.amend_ph", { mod: MOD })
    : t("git.commit.message_ph", { mod: MOD });

  useEffect(() => {
    if (!amendTarget) return;
    if (
      amendTarget.branch === index?.branch &&
      amendTarget.head === index?.head
    ) {
      return;
    }
    setAmendTarget(null);
    setMessage("");
  }, [amendTarget, index?.branch, index?.head]);

  useEffect(() => {
    if (!enabled) return;
    const el = messageRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [message, enabled]);

  useEffect(
    () => () => {
      if (generateAbortRef.current) {
        generateAbortRef.current.abort();
        generateAbortRef.current = null;
        setBusy(null);
      }
    },
    [cwd, setBusy],
  );

  const generate = async () => {
    if (!canGenerate || generateAbortRef.current) return;
    const controller = new AbortController();
    generateAbortRef.current = controller;
    setBusy("generate");
    try {
      const generated = await generateCommitMessage(
        cwd,
        textHarness,
        controller.signal,
      );
      if (!controller.signal.aborted) setMessage(generated);
    } catch (error) {
      if (!controller.signal.aborted) reportGitError(error);
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
        setBusy(null);
      }
    }
  };

  const cancelGenerate = () => {
    generateAbortRef.current?.abort();
    generateAbortRef.current = null;
    setBusy(null);
  };

  const toggleAmend = async () => {
    setMenuOpen(false);
    if (amend) {
      setAmendTarget(null);
      return;
    }
    try {
      const headMessage = await gitHeadMessage(cwd);
      if (!message.trim()) setMessage(headMessage);
      setAmendTarget({
        branch: index?.branch ?? null,
        head: index?.head ?? null,
      });
    } catch (error) {
      reportGitError(error);
    }
  };

  return {
    message,
    setMessage,
    amend,
    setAmendTarget,
    menuOpen,
    setMenuOpen,
    messageRef,
    canGenerate,
    canCommit,
    canEditMessage,
    canOpenMenu,
    messageLabel,
    generate,
    cancelGenerate,
    toggleAmend,
  };
}
