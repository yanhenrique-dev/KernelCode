import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { formatRelativeTime } from "../../inbox/model/githubTasks";
import { useMarkdownMode } from "../../sessions/ui/MarkdownModeToggle";
import { noteTitle, upsertNote, type Note } from "../data/notes";
import { enqueueNoteSave } from "./noteSaveQueue";
import { useNoteImageDrop } from "./useNoteImageDrop";

type Edits = Partial<Pick<Note, "title" | "body" | "tags">>;

type Options = {
  note: Note;
  onSaved: (note: Note) => void;
  onDelete: (id: string) => void | Promise<void>;
};

/** Editing, autosave, project moves, and delete for one note. */
export function useNoteEditor({ note, onSaved, onDelete }: Options) {
  const blank = !note.body.trim() && note.title === "Untitled";
  const [mode, setMode] = useMarkdownMode(note.id);
  const previewTabId = useId();
  const sourceTabId = useId();
  const tabPanelId = useId();
  const [edits, setEdits] = useState<Edits>({});
  const title = edits.title ?? note.title;
  const body = edits.body ?? note.body;
  const tags = edits.tags ?? note.tags;
  // Keep only an unsaved choice locally so completed moves survive reopening.
  const [projectChange, setProjectChange] = useState<{ path: string } | null>(
    null,
  );
  const sourceCwd = projectChange?.path ?? note.sourceCwd;
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const editsRef = useRef(edits);
  const bodyRef = useRef(body);
  const projectChangeRef = useRef(projectChange);
  const noteRef = useRef(note);
  const titleFieldRef = useRef<HTMLInputElement>(null);
  const sourceFieldRef = useRef<HTMLTextAreaElement>(null);
  const skipSave = useRef(false);
  const saveTimer = useRef<number | null>(null);
  // Title the user finished typing (blur/close). Any later title edit drops
  // it; a save clears it only if the same request is still current.
  const finalizeRef = useRef<{ title: string } | null>(null);
  const onSavedRef = useRef(onSaved);
  bodyRef.current = body;
  noteRef.current = note;
  onSavedRef.current = onSaved;
  const time = formatRelativeTime(new Date(note.updatedAt).toISOString());

  useEffect(() => {
    if (blank) setMode("source");
    // New untitled notes open in source so typing isn't behind the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editNote = useCallback((change: Edits) => {
    const next = { ...editsRef.current, ...change };
    editsRef.current = next;
    if (change.body !== undefined) bodyRef.current = change.body;
    setEdits(next);
  }, []);

  const persist = useCallback(async (latest?: Note) => {
    if (skipSave.current) return;
    const current = latest ?? noteRef.current;
    const changes = editsRef.current;
    const nextBody = changes.body ?? current.body;
    const titleFocused = document.activeElement === titleFieldRef.current;
    const nextTitle =
      (changes.title ?? current.title).trim() ||
      (titleFocused ? current.title : noteTitle(nextBody));
    const nextTags = changes.tags ?? current.tags;
    const nextProject = projectChangeRef.current;
    const acceptSaved = (saved: Note) => {
      noteRef.current = saved;
      // A completed save only clears the edits included in that request.
      const remaining = { ...editsRef.current };
      // Keep the focused draft, including blanks and spaces, until blur.
      // Leave the draft for a queued blur or unmount save to commit as well.
      if (
        remaining.title === changes.title &&
        !titleFocused &&
        document.activeElement !== titleFieldRef.current
      ) {
        delete remaining.title;
      }
      if (remaining.body === changes.body) delete remaining.body;
      if (remaining.tags === changes.tags) delete remaining.tags;
      editsRef.current = remaining;
      bodyRef.current = remaining.body ?? saved.body;
      setEdits(remaining);
      if (projectChangeRef.current === nextProject) {
        projectChangeRef.current = null;
        setProjectChange(null);
      }
      setSaveError(null);
    };
    // Bound to the finished title so a newer partial edit never finalizes.
    const finalizeRequest = finalizeRef.current;
    const finalizeSlug = finalizeRequest?.title === nextTitle;
    if (
      !finalizeSlug &&
      nextTitle === current.title &&
      nextBody === current.body &&
      sameTags(nextTags, current.tags) &&
      (!nextProject || nextProject.path === current.sourceCwd)
    ) {
      acceptSaved(current);
      return current;
    }
    try {
      const saved = await upsertNote({
        id: current.id,
        title: nextTitle,
        body: nextBody,
        tags: nextTags,
        ...(finalizeSlug ? { finalizeSlug } : {}),
        ...(nextProject ? { sourceCwd: nextProject.path } : {}),
      });
      if (finalizeSlug && finalizeRef.current === finalizeRequest) {
        finalizeRef.current = null;
      }
      acceptSaved(saved);
      onSavedRef.current(saved);
      return saved;
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : String(err));
      return current;
    }
  }, []);

  const saveNow = useCallback(() => {
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    return enqueueNoteSave(note.id, persist);
  }, [note.id, persist]);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void saveNow();
    }, 400);
  }, [saveNow]);

  const deleteCurrentNote = useCallback(() => {
    // The queued save would otherwise write the note back after the delete;
    // a failed delete has to put autosave back instead of leaving it off for
    // the rest of the session.
    skipSave.current = true;
    setDeleteError(null);
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    void enqueueNoteSave(note.id, () => onDelete(note.id)).catch(
      (error: unknown) => {
        skipSave.current = false;
        setDeleteError(error instanceof Error ? error.message : String(error));
      },
    );
  }, [note.id, onDelete]);

  const editBody = useCallback(
    (next: string) => editNote({ body: next }),
    [editNote],
  );

  const image = useNoteImageDrop({
    noteId: note.id,
    bodyRef,
    sourceFieldRef,
    editBody,
    scheduleSave,
    setSaveError,
  });

  useEffect(() => {
    return () => {
      // Only notes whose slug is still pending need a finalizing save.
      if (noteRef.current.slugPending) {
        finalizeRef.current = {
          title:
            (editsRef.current.title ?? noteRef.current.title).trim() ||
            noteTitle(bodyRef.current),
        };
      }
      void saveNow();
    };
  }, [saveNow]);

  const onTitleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.currentTarget.blur();
  };

  const onTitleChange = (next: string) => {
    finalizeRef.current = null;
    editNote({ title: next });
    scheduleSave();
  };

  const onTitleBlur = () => {
    const next = title.trim() || noteTitle(body);
    if (next !== title) editNote({ title: next });
    if (noteRef.current.slugPending) {
      finalizeRef.current = { title: next };
    }
    void saveNow();
  };

  const onBodyChange = (next: string) => {
    editNote({ body: next });
    scheduleSave();
  };

  const onTagsChange = (next: string[]) => {
    editNote({ tags: next });
    scheduleSave();
  };

  const onProjectSelect = (path: string) => {
    const change = { path };
    projectChangeRef.current = change;
    setProjectChange(change);
    void saveNow();
  };

  const retrySave = () => {
    setSaveError(null);
    void saveNow();
  };

  const canAddToChat = Boolean(body.trim());
  const draft: Note = {
    ...note,
    title: title.trim() || noteTitle(body),
    body,
    tags,
    sourceCwd,
  };

  return {
    blank,
    mode,
    setMode,
    previewTabId,
    sourceTabId,
    tabPanelId,
    title,
    body,
    tags,
    sourceCwd,
    time,
    saveError,
    deleteError,
    canAddToChat,
    draft,
    titleFieldRef,
    sourceFieldRef,
    imageDrag: image.imageDrag,
    imageBusy: image.imageBusy,
    dropZoneRef: image.dropZoneRef,
    onDragOver: image.onDragOver,
    onDragLeave: image.onDragLeave,
    onDrop: image.onDrop,
    onTitleChange,
    onTitleBlur,
    onTitleKeyDown,
    onBodyChange,
    onTagsChange,
    onProjectSelect,
    deleteCurrentNote,
    retrySave,
  };
}

function sameTags(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((tag, index) => tag === right[index])
  );
}
