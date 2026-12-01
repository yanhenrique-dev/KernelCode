import { File, Trash2 } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { MarkdownSourceEditor } from "../../sessions/ui/MarkdownSourceEditor";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import type { RecentProject } from "../../projects/model/recents";
import type { Note } from "../data/notes";
import { NoteTagsEditor } from "./NoteTagsEditor";
import { useNoteEditor } from "./useNoteEditor";

type NoteDetailProps = {
  note: Note | null;
  recents: RecentProject[];
  activeCwd?: string;
  onSaved: (note: Note) => void;
  onDelete: (id: string) => void | Promise<void>;
  onAddToChat: (note: Note) => void;
};

export function NoteDetail({
  note,
  recents,
  activeCwd,
  onSaved,
  onDelete,
  onAddToChat,
}: NoteDetailProps) {
  const { t } = useLocale();
  if (!note) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-center px-6 text-center">
        <File aria-hidden="true" className="mb-3 size-6 text-content/30" strokeWidth={1.75} />
        <p className="text-[13px] text-content/45">{t("notes.list.select")}</p>
      </div>
    );
  }
  return (
    <NoteEditor
      key={note.id}
      note={note}
      recents={recents}
      activeCwd={activeCwd}
      onSaved={onSaved}
      onDelete={onDelete}
      onAddToChat={onAddToChat}
    />
  );
}

function NoteEditor({
  note,
  recents,
  activeCwd,
  onSaved,
  onDelete,
  onAddToChat,
}: {
  note: Note;
  recents: RecentProject[];
  activeCwd?: string;
  onSaved: (note: Note) => void;
  onDelete: (id: string) => void | Promise<void>;
  onAddToChat: (note: Note) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const editor = useNoteEditor({ note, onSaved, onDelete });
  const {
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
    imageDrag,
    imageBusy,
    dropZoneRef,
    onDragOver,
    onDragLeave,
    onDrop,
    onTitleChange,
    onTitleBlur,
    onTitleKeyDown,
    onBodyChange,
    onTagsChange,
    onProjectSelect,
    deleteCurrentNote,
    retrySave,
  } = editor;

  return (
    <div
      ref={lockOverscroll}
      className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-8 py-8">
        <header className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-2 text-[12px] text-content/50">
            <File aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span>{t('card.note.title')}</span>
            {note.slug ? (
              <span className="min-w-0 truncate">{note.slug}</span>
            ) : null}
            <SearchableProjectPicker
              cwd={sourceCwd ?? "~"}
              recents={recents}
              mode="move"
              railCwd={activeCwd}
              buttonClassName="px-1.5"
              onSelectProject={onProjectSelect}
            />
          </div>
          <input
            ref={titleFieldRef}
            value={title}
            onChange={(event) => onTitleChange(event.target.value)}
            onBlur={onTitleBlur}
            onKeyDown={onTitleKeyDown}
            aria-label={t("notes.detail.title_label")}
            className="w-full border-0 bg-transparent p-0 text-[20px] font-semibold leading-tight text-content outline-none placeholder:text-content/35"
            placeholder={t("card.note.untitled")}
          />
          {time ? (
            <div className="text-[12px] text-content/50">
              {t("common.updated")} {time}
            </div>
          ) : null}
          <NoteTagsEditor tags={tags} onChange={onTagsChange} />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={!canAddToChat}
              onClick={() => onAddToChat(draft)}
              className="inline-flex items-center gap-1 rounded-md bg-content px-3 h-6.5 text-[12px] text-background-base hover:bg-content/80 disabled:cursor-default disabled:opacity-40"
            >
              {t("editor.select.add_chat")}
            </button>
            <button
              type="button"
              onClick={deleteCurrentNote}
              className="inline-flex items-center gap-1.5 rounded-md px-3 h-7 text-[12px] text-content/70 hover:bg-content/10 hover:text-red-400"
            >
              <Trash2 aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              {t("shell.sidebar.delete")}
            </button>
          </div>
          {deleteError ? (
            <div
              role="alert"
              className="flex items-center gap-2 text-[12px] text-red-400/90"
            >
              <span>{t("notes.detail.delete_error", { error: deleteError })}</span>
              <button
                type="button"
                onClick={deleteCurrentNote}
                className="shrink-0 underline hover:no-underline"
              >
                {t("queue.retry")}
              </button>
            </div>
          ) : null}
          {saveError ? (
            <div
              role="alert"
              className="flex items-center gap-2 text-[12px] text-red-400/90"
            >
              <span>
                {t("notes.detail.save_error", { error: saveError })}
              </span>
              <button
                type="button"
                onClick={retrySave}
                className="shrink-0 underline hover:no-underline"
              >
                {t("queue.retry")}
              </button>
            </div>
          ) : null}
        </header>
        <div
          role="tablist"
          aria-label={t("notes.detail.sections")}
          className="flex h-9 items-stretch gap-4 border-b border-stroke"
        >
          <NoteDetailTab
            id={previewTabId}
            controls={tabPanelId}
            label={t("notes.detail.tab_preview")}
            selected={mode === "preview"}
            onSelect={() => setMode("preview")}
          />
          <NoteDetailTab
            id={sourceTabId}
            controls={tabPanelId}
            label={t("notes.detail.tab_source")}
            selected={mode === "source"}
            onSelect={() => setMode("source")}
          />
        </div>
        <div
          ref={dropZoneRef}
          id={tabPanelId}
          role="tabpanel"
          aria-labelledby={mode === "source" ? sourceTabId : previewTabId}
          aria-busy={imageBusy}
          className={`relative min-h-[448px] rounded-lg border transition-colors ${
            imageDrag ? "border-accent/60 bg-accent/5" : "border-transparent"
          }`}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          {imageDrag || imageBusy ? (
            <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-lg bg-background-base/80 text-[12px] text-content/70 backdrop-blur-sm">
              {imageBusy ? t("notes.detail.drop_adding") : t("notes.detail.drop_hint")}
            </div>
          ) : null}
          {mode === "source" ? (
            <MarkdownSourceEditor
              textareaRef={sourceFieldRef}
              autoFocus={blank}
              value={body}
              onChange={onBodyChange}
            />
          ) : body.trim() ? (
            <AgentMarkdown text={body} cwd={sourceCwd} hardBreaks />
          ) : (
            <p className="text-[13px] text-content/45">{t("notes.list.no_description")}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function NoteDetailTab({
  id,
  controls,
  label,
  selected,
  onSelect,
}: {
  id: string;
  controls: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      role="tab"
      aria-selected={selected}
      aria-controls={controls}
      onClick={onSelect}
      className={`relative flex h-9 items-center text-[12px] leading-none ${
        selected ? "text-content" : "text-content/50 hover:text-content"
      }`}
    >
      {label}
      {selected ? (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-content" />
      ) : null}
    </button>
  );
}
