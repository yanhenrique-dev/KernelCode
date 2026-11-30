import { useCallback } from "react";
import type { RefObject } from "react";
import type { ProjectFile } from "../../../platform/tauri/fs";
import type { SessionFolderTarget } from "../model/sessionFolders";
import type { Attachment } from "../model/session";
import type { Skill, SlashToken } from "../../skills/model/skills";
import { replaceComposerText } from "./composerTextEdit";
import { replaceSlashToken } from "../../skills/model/skills";
import {
  replaceMentionToken,
  mentionLabel,
  type MentionIndex,
  type MentionToken,
} from "../../files/model/fileMentions";
import { resizeComposer } from "../model/composerResize";
import { MCP_COMMAND } from "../model/mcpCommand";
import { SESSION_FOLDER_COMMAND } from "../model/sessionFolderCommand";
import { BTW_COMMAND } from "../model/btw";

import { isNoteMentionPath } from "../../notes/data/notes";

export function useComposerPicks({
  ref,
  slashRef,
  mentionRef,
  mentionIndexRef,
  onDraftChange,
  syncHasValue,
  attachmentsRef,
  openMcpPicker,
  openSessionFolderPicker,
  onPlaceInFolder,
  setSessionFolderOpen,
  setSessionFolderSelected,
  setDraft,
  setSlash,
  setCreatingSkill,
  setMention,
  enterBtwFromPrefix,
}: {
  ref: RefObject<HTMLTextAreaElement | null>;
  slashRef: RefObject<SlashToken | null>;
  mentionRef: RefObject<MentionToken | null>;
  mentionIndexRef: RefObject<MentionIndex>;
  onDraftChange?: (draft: string) => void;
  syncHasValue: (text: string, files: Attachment[]) => void;
  attachmentsRef: RefObject<Attachment[]>;
  openMcpPicker: (caret: number) => void;
  openSessionFolderPicker: () => void;
  onPlaceInFolder?: (target: SessionFolderTarget) => void;
  setSessionFolderOpen: (open: boolean) => void;
  setSessionFolderSelected: (selected: boolean) => void;
  setDraft: (draft: string) => void;
  setSlash: (token: SlashToken | null) => void;
  setCreatingSkill: (creating: boolean) => void;
  setMention: (token: MentionToken | null) => void;
  enterBtwFromPrefix: (el: HTMLTextAreaElement) => boolean;
}) {
  const pickSkill = useCallback(
    (skill: Skill) => {
      const el = ref.current;
      const token = slashRef.current;
      if (!el || !token) {
        setSlash(null);
        setCreatingSkill(false);
        return;
      }
      if (skill.kind === "builtin" && skill.name === MCP_COMMAND.name) {
        const next = `${el.value.slice(0, token.start)}${el.value.slice(token.end).replace(/^\s/, "")}`;
        replaceComposerText(el, next, { caret: token.start });
        resizeComposer(el);
        setDraft(next);
        onDraftChange?.(next);
        syncHasValue(next, attachmentsRef.current);
        setSlash(null);
        openMcpPicker(token.start);
        return;
      }
      const sessionFolderCommand =
        skill.kind === "builtin" &&
        skill.name === SESSION_FOLDER_COMMAND.name &&
        !!onPlaceInFolder;
      if (sessionFolderCommand) {
        const next = replaceSlashToken(
          el.value,
          token,
          SESSION_FOLDER_COMMAND.invocation,
        );
        let cursor = token.start + SESSION_FOLDER_COMMAND.invocation.length + 1;
        if (next[cursor] === " ") cursor += 1;
        replaceComposerText(el, next, { caret: cursor });
        resizeComposer(el);
        setDraft(next);
        syncHasValue(next, attachmentsRef.current);
        setSlash(null);
        setCreatingSkill(false);
        openSessionFolderPicker();
        return;
      }
      const next = replaceSlashToken(el.value, token, skill.invocation);
      let cursor = token.start + skill.invocation.length + 1;
      if (next[cursor] === " ") cursor += 1;
      replaceComposerText(el, next, { caret: cursor });
      resizeComposer(el);
      setDraft(next);
      syncHasValue(next, attachmentsRef.current);
      setSlash(null);
      setCreatingSkill(false);
      if (skill.kind === "builtin" && skill.name === BTW_COMMAND.name) {
        enterBtwFromPrefix(el);
      }
      el.focus();
    },
    [
      enterBtwFromPrefix,
      openMcpPicker,
      onDraftChange,
      onPlaceInFolder,
      openSessionFolderPicker,
      syncHasValue,
      attachmentsRef,
      ref,
      setCreatingSkill,
      setDraft,
      setSlash,
      slashRef,
    ],
  );

  const pickMention = useCallback(
    (file: ProjectFile) => {
      const el = ref.current;
      const token = mentionRef.current;
      if (!el || !token) {
        setMention(null);
        return;
      }
      const label = isNoteMentionPath(file.path)
        ? file.relative
        : mentionLabel(file, mentionIndexRef.current);
      const next = replaceMentionToken(el.value, token, label);
      let cursor = token.start + label.length + 1;
      if (next[cursor] === " ") cursor += 1;
      replaceComposerText(el, next, { caret: cursor });
      resizeComposer(el);
      setDraft(next);
      syncHasValue(next, attachmentsRef.current);
      setMention(null);
      el.focus();
    },
    [
      syncHasValue,
      attachmentsRef,
      mentionIndexRef,
      mentionRef,
      ref,
      setDraft,
      setMention,
    ],
  );

  const pickSessionFolder = useCallback(
    (target: SessionFolderTarget) => {
      setSessionFolderOpen(false);
      setSessionFolderSelected(true);
      onPlaceInFolder?.(target);
      const el = ref.current;
      if (!el) return;
      const cursor = el.selectionStart ?? el.value.length;
      if (/^\s*\/add-to-folder$/i.test(el.value)) {
        const next = `${el.value} `;
        replaceComposerText(el, next);
        resizeComposer(el);
        setDraft(next);
        syncHasValue(next, attachmentsRef.current);
      } else {
        el.setSelectionRange(cursor, cursor);
      }
      requestAnimationFrame(() => el.focus());
    },
    [
      attachmentsRef,
      onPlaceInFolder,
      ref,
      setDraft,
      setSessionFolderOpen,
      setSessionFolderSelected,
      syncHasValue,
    ],
  );

  return { pickSkill, pickMention, pickSessionFolder };
}
