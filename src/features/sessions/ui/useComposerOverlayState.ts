import { useCallback, useEffect, useRef, useState } from "react";
import {
  mentionTokenAt,
  type MentionToken,
} from "../../files/model/fileMentions";
import {
  hasNativeCommands,
  slashTokenAt,
  type SlashToken,
} from "../../skills/model/skills";
import type { HarnessId } from "../model/session";
import {
  loadSessionFolders,
  type SessionFolder,
} from "../model/sessionFolders";

type Options = {
  cwd: string;
  harness: HarnessId;
};

/**
 * The composer's local pickers: plus menu, slash and mention tokens, skill
 * creation, and the session-folder menu, with the derived open state.
 */
export function useComposerOverlayState({ cwd, harness }: Options) {
  const plusRef = useRef<HTMLDivElement>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [slash, setSlash] = useState<SlashToken | null>(null);
  const [skillActive, setSkillActive] = useState(0);
  const [creatingSkill, setCreatingSkill] = useState(false);
  const [sessionFolderOpen, setSessionFolderOpen] = useState(false);
  const [sessionFolders, setSessionFolders] = useState<SessionFolder[]>([]);
  const [sessionFolderSelected, setSessionFolderSelected] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);
  const [mention, setMention] = useState<MentionToken | null>(null);
  const [mentionActive, setMentionActive] = useState(0);

  const slashRef = useRef<SlashToken | null>(slash);
  const mentionRef = useRef<MentionToken | null>(mention);
  slashRef.current = slash;
  mentionRef.current = mention;

  const skillPickerOpen = creatingSkill || slash !== null;
  const pickerOpen = skillPickerOpen || sessionFolderOpen;

  const syncTokensFromTextarea = useCallback(
    (el: HTMLTextAreaElement) => {
      if (creatingSkill) return;
      const cursor = el.selectionStart ?? 0;
      const token = slashTokenAt(el.value, cursor, hasNativeCommands(harness));
      setSlash(token);
      setMention(token ? null : mentionTokenAt(el.value, cursor));
    },
    [creatingSkill, harness],
  );

  const openSessionFolderPicker = useCallback(() => {
    setSessionFolders(loadSessionFolders(cwd));
    setSessionFolderOpen(true);
  }, [cwd]);

  /** Quote insertion replaces the draft's token context. */
  const resetTransientOverlays = useCallback(() => {
    setSlash(null);
    setMention(null);
    setCreatingSkill(false);
    setCreateError(null);
  }, []);

  /** A draft reset discards every picker that pointed into the old text. */
  const resetAfterDraftReset = useCallback(() => {
    resetTransientOverlays();
    setSessionFolderSelected(false);
    setSessionFolderOpen(false);
    setPlusOpen(false);
  }, [resetTransientOverlays]);

  useEffect(() => {
    setSkillActive(0);
  }, [slash?.query, cwd]);

  useEffect(() => {
    setSessionFolderOpen(false);
    setSessionFolderSelected(false);
  }, [cwd]);

  useEffect(() => {
    setMentionActive(0);
  }, [mention?.query, cwd]);

  return {
    plusRef,
    plusOpen,
    setPlusOpen,
    slash,
    setSlash,
    slashRef,
    mention,
    setMention,
    mentionRef,
    mentionActive,
    setMentionActive,
    skillActive,
    setSkillActive,
    creatingSkill,
    setCreatingSkill,
    sessionFolderOpen,
    setSessionFolderOpen,
    sessionFolders,
    sessionFolderSelected,
    setSessionFolderSelected,
    createError,
    setCreateError,
    createBusy,
    setCreateBusy,
    skillPickerOpen,
    pickerOpen,
    syncTokensFromTextarea,
    openSessionFolderPicker,
    resetTransientOverlays,
    resetAfterDraftReset,
  };
}
