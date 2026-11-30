import type {
  Dispatch,
  KeyboardEvent,
  SetStateAction,
} from "react";
import type { ProjectFile } from "../../../platform/tauri/fs";
import type { MentionToken } from "../../files/model/fileMentions";
import type { Skill, SlashToken } from "../../skills/model/skills";
import { isImeComposition } from "../../../shared/lib/keyboard";
import { consumeBtwCommand } from "../model/btw";
import { isCompactCommand } from "../model/compact";
import { isMcpCommand } from "../model/mcpCommand";
import {
  isSessionFolderCommand,
  runsSessionFolderCommandOnSpace,
} from "../model/sessionFolderCommand";

type Options = {
  disabled: boolean;
  creatingSkill: boolean;
  mentionOpen: boolean;
  rankedFiles: ProjectFile[];
  mentionActive: number;
  setMentionActive: Dispatch<SetStateAction<number>>;
  setMention: (value: MentionToken | null) => void;
  pickMention: (file: ProjectFile) => void;
  slash: SlashToken | null;
  rankedSkills: Skill[];
  skillActive: number;
  setSkillActive: Dispatch<SetStateAction<number>>;
  setSlash: (value: SlashToken | null) => void;
  pickSkill: (skill: Skill) => void;
  editLastTurnSupported: boolean;
  navigationEmpty: boolean;
  recallLastTurn: () => void;
  submit: (value: string) => void;
  openSessionFolderPicker: () => void;
};

/** Keyboard handling for the composer field: pickers, commands and submit. */
export function createComposerKeyDown({
  disabled,
  creatingSkill,
  mentionOpen,
  rankedFiles,
  mentionActive,
  setMentionActive,
  setMention,
  pickMention,
  slash,
  rankedSkills,
  skillActive,
  setSkillActive,
  setSlash,
  pickSkill,
  editLastTurnSupported,
  navigationEmpty,
  recallLastTurn,
  submit,
  openSessionFolderPicker,
}: Options) {
  return (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    if (isImeComposition(e.nativeEvent)) return;
    if (creatingSkill) return;
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      consumeBtwCommand(e.currentTarget.value).matched
    ) {
      e.preventDefault();
      submit(e.currentTarget.value);
      return;
    }

    if (
      e.key === " " &&
      runsSessionFolderCommandOnSpace({
        text: e.currentTarget.value,
        selectionStart: e.currentTarget.selectionStart,
        selectionEnd: e.currentTarget.selectionEnd,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
      })
    ) {
      e.preventDefault();
      openSessionFolderPicker();
      return;
    }

    if (mentionOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (rankedFiles.length === 0) return;
        setMentionActive((index) => (index + 1) % rankedFiles.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (rankedFiles.length === 0) return;
        setMentionActive(
          (index) => (index - 1 + rankedFiles.length) % rankedFiles.length,
        );
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMention(null);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const file = rankedFiles[mentionActive];
        if (file) pickMention(file);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        const file = rankedFiles[mentionActive];
        if (file) {
          e.preventDefault();
          pickMention(file);
          return;
        }
        setMention(null);
      }
    }

    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      (isCompactCommand(e.currentTarget.value) ||
        isMcpCommand(e.currentTarget.value) ||
        isSessionFolderCommand(e.currentTarget.value))
    ) {
      e.preventDefault();
      submit(e.currentTarget.value);
      return;
    }

    if (slash) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (rankedSkills.length === 0) return;
        setSkillActive((index) => (index + 1) % rankedSkills.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (rankedSkills.length === 0) return;
        setSkillActive(
          (index) => (index - 1 + rankedSkills.length) % rankedSkills.length,
        );
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlash(null);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const skill = rankedSkills[skillActive];
        if (skill) pickSkill(skill);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        const skill = rankedSkills[skillActive];
        if (skill) {
          e.preventDefault();
          pickSkill(skill);
          return;
        }
        if (!slash.query) {
          e.preventDefault();
          return;
        }
        setSlash(null);
      }
    }

    if (
      e.key === "ArrowUp" &&
      editLastTurnSupported &&
      navigationEmpty &&
      e.currentTarget.selectionStart === 0 &&
      e.currentTarget.selectionEnd === 0
    ) {
      e.preventDefault();
      recallLastTurn();
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit(e.currentTarget.value);
    }
  };
}
