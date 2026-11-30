import { useCallback, type RefObject } from "react";
import {
  createBlankSkill,
  type SlashToken,
} from "../../skills/model/skills";
import { resizeComposer } from "../model/composerResize";
import type { Attachment } from "../model/session";
import { replaceComposerText } from "./composerTextEdit";

type Options = {
  ref: RefObject<HTMLTextAreaElement | null>;
  slashRef: RefObject<SlashToken | null>;
  executionCwd: string;
  attachments: Attachment[];
  setDraft: (text: string) => void;
  syncHasValue: (text: string, files: Attachment[]) => void;
  setCreatingSkill: (creating: boolean) => void;
  setSlash: (value: SlashToken | null) => void;
  setCreateError: (error: string | null) => void;
  setCreateBusy: (busy: boolean) => void;
  syncTokensFromTextarea: (el: HTMLTextAreaElement) => void;
  refreshSkills: (options?: { refresh?: boolean }) => Promise<unknown>;
  onOpenFile?: (path: string) => void;
};

/** Creates a blank skill from the slash picker and opens it for editing. */
export function useComposerSkillCreation({
  ref,
  slashRef,
  executionCwd,
  attachments,
  setDraft,
  syncHasValue,
  setCreatingSkill,
  setSlash,
  setCreateError,
  setCreateBusy,
  syncTokensFromTextarea,
  refreshSkills,
  onOpenFile,
}: Options) {
  const createSkill = useCallback(
    (name: string, scope: "project" | "user") => {
      setCreateBusy(true);
      setCreateError(null);
      void createBlankSkill({ cwd: executionCwd, name, scope })
        .then((path) => {
          const el = ref.current;
          const token = slashRef.current;
          if (el && token) {
            const rest = el.value.slice(token.end).replace(/^\s/, "");
            const next = `${el.value.slice(0, token.start)}${rest}`;
            replaceComposerText(el, next, { caret: token.start });
            resizeComposer(el);
            setDraft(next);
            syncHasValue(next, attachments);
          }
          setCreatingSkill(false);
          setSlash(null);
          setCreateError(null);
          void refreshSkills({ refresh: true }).catch(() => undefined);
          onOpenFile?.(path);
          el?.focus();
        })
        .catch((err: unknown) => {
          setCreateError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => setCreateBusy(false));
    },
    [
      attachments,
      executionCwd,
      onOpenFile,
      ref,
      refreshSkills,
      setCreateBusy,
      setCreateError,
      setCreatingSkill,
      setDraft,
      setSlash,
      slashRef,
      syncHasValue,
    ],
  );

  const startSkillCreation = useCallback(() => {
    setCreatingSkill(true);
    setCreateError(null);
  }, [setCreateError, setCreatingSkill]);

  const cancelSkillCreation = useCallback(() => {
    setCreatingSkill(false);
    setCreateError(null);
    const el = ref.current;
    if (el) syncTokensFromTextarea(el);
    el?.focus();
  }, [ref, setCreateError, setCreatingSkill, syncTokensFromTextarea]);

  return { createSkill, startSkillCreation, cancelSkillCreation };
}
