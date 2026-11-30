import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  loadProjectFiles,
  peekProjectFiles,
  recentOpenedFiles,
  subscribeProjectFiles,
} from "../../files/model/fileIndex";
import {
  rankMentionFiles,
  sharedMentionIndex,
  type MentionIndex,
  type MentionToken,
} from "../../files/model/fileMentions";
import {
  loadNotes,
  notesAsProjectFiles,
  peekNotes,
  rankNoteFiles,
  type Note,
} from "../../notes/data/notes";
import { looksLikeProject } from "../../projects/model/recents";
import {
  loadNotesEnabled,
  subscribeNotesEnabled,
} from "../../settings/model/settings";

type Options = {
  cwd: string;
  executionCwd: string;
  enabled: boolean;
  remote: boolean;
  mention: MentionToken | null;
  setMentionActive: Dispatch<SetStateAction<number>>;
};

/**
 * The local project-file and note catalogs behind `@` mentions, plus the token
 * and ranked rows the picker shows. Remote sessions never read a local path.
 */
export function useComposerMentionCatalog({
  cwd,
  executionCwd,
  enabled,
  remote,
  mention,
  setMentionActive,
}: Options) {
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  // Local indexes (files, skills) must never read a remote session's path.
  const localCwd = remote ? "" : executionCwd;
  // Inactive tabs stay mounted. Their composers let go of the project listing
  // and pick it up again when shown.
  const fileCwd = enabled ? localCwd : "";
  const [files, setFiles] = useState(() => peekProjectFiles(fileCwd) ?? []);
  const [notes, setNotes] = useState<Note[]>(() => peekNotes() ?? []);

  const mentionOpen =
    !remote && mention !== null && (looksLikeProject(cwd) || notesEnabled);

  const mentionIndex = useMemo(
    () =>
      sharedMentionIndex(files, notesEnabled ? notesAsProjectFiles(notes) : []),
    [files, notes, notesEnabled],
  );
  const mentionIndexRef = useRef<MentionIndex>(mentionIndex);
  mentionIndexRef.current = mentionIndex;

  const rankedFiles = useMemo(() => {
    if (!mentionOpen) return [];
    const fileHits = looksLikeProject(executionCwd)
      ? rankMentionFiles(
          files,
          mention?.query ?? "",
          recentOpenedFiles(executionCwd),
        )
      : [];
    const noteHits = notesEnabled
      ? rankNoteFiles(notes, mention?.query ?? "")
      : [];
    const seen = new Set(noteHits.map((file) => file.path));
    return [...noteHits, ...fileHits.filter((file) => !seen.has(file.path))];
  }, [executionCwd, files, mention?.query, mentionOpen, notes, notesEnabled]);

  useEffect(() => {
    let cancelled = false;
    const apply = (next: typeof files) => {
      if (!cancelled) setFiles(next);
    };
    const cached = peekProjectFiles(fileCwd);
    apply(cached ?? []);
    if (!fileCwd) return;
    void loadProjectFiles(fileCwd, mentionOpen)
      .then(apply)
      .catch(() => undefined);
    const unsub = subscribeProjectFiles(() => {
      const next = peekProjectFiles(fileCwd);
      if (next) apply(next);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [fileCwd, mentionOpen]);

  useEffect(() => {
    if (!mentionOpen || !notesEnabled) return;
    let cancelled = false;
    void loadNotes().then((next) => {
      if (!cancelled) setNotes(next);
    });
    return () => {
      cancelled = true;
    };
  }, [mentionOpen, notesEnabled]);

  useEffect(() => {
    setMentionActive(0);
  }, [mention?.query, cwd, setMentionActive]);

  useEffect(() => {
    setMentionActive((index) =>
      rankedFiles.length === 0 ? 0 : Math.min(index, rankedFiles.length - 1),
    );
  }, [rankedFiles.length, setMentionActive]);

  return {
    notesEnabled,
    mentionOpen,
    mentionIndex,
    mentionIndexRef,
    rankedFiles,
    mentionLoading:
      looksLikeProject(executionCwd) &&
      peekProjectFiles(executionCwd) == null,
  };
}
