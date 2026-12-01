import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { File } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { OverlayNav } from "../../../shared/ui/OverlayNav";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import { looksLikeProject, type RecentProject } from "../../projects/model/recents";
import { inProjectScope } from "../../projects/model/projectScope";
import { NoteDetail } from "./NoteDetail";
import { NotesList } from "./NotesList";
import {
  createNote,
  deleteNote,
  loadNotes,
  NOTES_CHANGED_EVENT,
  noteSourceProject,
  peekNotes,
  requestAddNoteToChat,
  type Note,
} from "../data/notes";

/** Remembers the last open note across mount and scope changes. */
let rememberedNoteId: string | null = null;

type Props = {
  tabbed?: boolean;
  active?: boolean;
  besideRail?: boolean;
  cwd?: string;
  /** Lists only this project's notes, plus project-less ones. */
  scopeProject?: string;
  recents: RecentProject[];
  onClose: () => void;
  onToggleSidebar?: () => void;
};

export function NotesView({
  tabbed = false,
  active = true,
  besideRail = false,
  cwd,
  scopeProject,
  recents,
  onClose,
  onToggleSidebar,
}: Props) {
  const { t } = useLocale();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [notes, setNotes] = useState<Note[]>(() => peekNotes() ?? []);
  const [loading, setLoading] = useState(() => peekNotes() === null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const cached = peekNotes();
    return (
      cached?.find((note) => note.id === rememberedNoteId)?.id ??
      cached?.[0]?.id ??
      rememberedNoteId
    );
  });
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await loadNotes(true);
      setNotes(next);
      setError(null);
      setSelectedId((current) => {
        const preferred = current ?? rememberedNoteId;
        if (preferred && next.some((note) => note.id === preferred)) {
          return preferred;
        }
        return next[0]?.id ?? null;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener(NOTES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(NOTES_CHANGED_EVENT, refresh);
  }, [refresh]);

  useEffect(() => {
    rememberedNoteId = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  const scoped = useMemo(
    () =>
      scopeProject
        ? notes.filter((note) => inProjectScope(note.sourceCwd, scopeProject))
        : notes,
    [notes, scopeProject],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return scoped;
    return scoped.filter((note) => {
      const project = noteSourceProject(note.sourceCwd)?.toLowerCase() ?? "";
      return (
        note.title.toLowerCase().includes(needle) ||
        note.body.toLowerCase().includes(needle) ||
        note.slug.toLowerCase().includes(needle) ||
        note.tags.some((tag) => tag.includes(needle.replace(/^#/, ""))) ||
        project.includes(needle)
      );
    });
  }, [scoped, query]);

  // A note from another project stays remembered, but a scoped list opens on
  // its own first note instead.
  const selected =
    visible.find((note) => note.id === selectedId) ??
    scoped.find((note) => note.id === selectedId) ??
    (scopeProject ? (visible[0] ?? null) : null);

  const onCreate = async () => {
    if (creating) return;
    setCreating(true);
    try {
      // A blank title marks the note's generated slug as pending.
      const note = await createNote({
        title: "",
        body: "",
        ...(cwd && looksLikeProject(cwd) ? { sourceCwd: cwd } : {}),
      });
      setNotes(await loadNotes(true));
      setSelectedId(note.id);
      setQuery("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  const onSaved = (note: Note) => {
    setNotes((current) => {
      const next = current.map((item) => (item.id === note.id ? note : item));
      next.sort(
        (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
      );
      return next;
    });
  };

  const onDelete = async (id: string) => {
    try {
      await deleteNote(id);
      setError(null);
      const next = await loadNotes(true);
      setNotes(next);
      setSelectedId((current) => {
        if (current !== id) return current;
        return next[0]?.id ?? null;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      // The editor clears its skipped-save flag only on rejection; swallowing
      // it here would leave autosave off for the rest of the session.
      throw err;
    }
  };

  const onAddToChat = (note: Note) => {
    requestAddNoteToChat(note);
    onClose();
  };

  return (
    <div
      role="region"
      aria-label={t("notes.list.region")}
      data-app-notes
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {!tabbed ? (
        <div
          data-app-view-header
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {besideRail ? null : (
            <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
            <File
              aria-hidden="true"
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
            />
            <span className="min-w-0 truncate text-content">{t('notes.list.region')}</span>
          </div>
          <WindowControls />
        </div>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1">
        <NotesList
          notes={notes}
          visible={visible}
          selectedId={selected?.id ?? null}
          loading={loading}
          error={error}
          creating={creating}
          query={query}
          onQueryChange={setQuery}
          onCreate={() => void onCreate()}
          onSelectNote={setSelectedId}
        />
        <NoteDetail
          note={selected}
          recents={recents}
          activeCwd={cwd}
          onSaved={onSaved}
          onDelete={onDelete}
          onAddToChat={onAddToChat}
        />
      </div>
    </div>
  );
}
