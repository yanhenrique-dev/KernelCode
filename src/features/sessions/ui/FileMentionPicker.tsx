import { StickyNote } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { useEffect, useRef } from "react";
import type { RankedFile } from "../../files/model/fileIndex";
import { isNoteMentionPath } from "../../notes/data/notes";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { MatchText } from "../../../shared/ui/MatchText";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";

type Props = {
  files: RankedFile[];
  query: string;
  active: number;
  loading?: boolean;
  includeNotes?: boolean;
  onActive: (index: number) => void;
  onPick: (file: RankedFile) => void;
};

export function FileMentionPicker({
  files,
  query,
  active,
  loading,
  includeNotes = false,
  onActive,
  onPick,
}: Props) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const { t } = useLocale();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div
      data-mention-picker
      className="overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl"
    >
      {files.length === 0 ? (
        <p className="px-3 py-2.5 text-[12px] text-content/50">
            {loading
              ? t("picker.file.indexing")
              : query.trim()
                ? includeNotes
                  ? t("mention.empty.notes.no_match")
                  : t("mention.empty.folders.no_match")
                : includeNotes
                  ? t("mention.empty.notes.none")
                  : t("mention.empty.folders.none")}
        </p>
      ) : (
        <div
          ref={lockOverscroll}
          role="listbox"
          aria-label={t(
            includeNotes ? "mention.section.notes" : "mention.section.folders",
          )}
          className="max-h-[min(240px,40vh)] overflow-y-auto overscroll-none px-1 py-1"
        >
          <SlidingMenuList
            activeKey={active >= 0 ? String(active) : null}
            onActive={(index) => onActive(index)}
          >
            {files.map((file, index) => {
              const highlighted = index === active;
              const note = isNoteMentionPath(file.path);
              const slash = file.relative.lastIndexOf("/");
              const dir = note
                ? ""
                : slash === -1
                  ? ""
                  : file.relative.slice(0, slash);
              const nameOffset = slash === -1 ? 0 : slash + 1;
              const dirPositions = file.positions.filter((pos) => pos < slash);
              const namePositions = note
                ? file.positions
                : file.positions
                    .filter((pos) => pos >= nameOffset)
                    .map((pos) => pos - nameOffset);
              return (
                <button
                  key={file.path}
                  ref={highlighted ? activeRef : undefined}
                  type="button"
                  role="option"
                  aria-selected={highlighted}
                  data-menu-row={index}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPick(file)}
                  className="relative z-10 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] leading-none text-content"
                >
                  <span className="shrink-0">
                    {isNoteMentionPath(file.path) ? (
                      <StickyNote aria-hidden className="size-3.5" strokeWidth={1.75} />
                    ) : (
                      <FileTypeIcon
                        name={file.name}
                        isDir={Boolean(file.isDir)}
                        size={15}
                      />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate ${
                      highlighted ? "text-mention" : ""
                    }`}
                  >
                    <MatchText
                      text={file.name}
                      positions={namePositions}
                      active={Boolean(query.trim())}
                    />
                    {file.isDir ? "/" : null}
                  </span>
                  {note ? (
                    <span className="shrink-0 font-mono text-[11px] text-content/40">
                      {t("card.note.title")}
                    </span>
                  ) : dir ? (
                    <span className="min-w-0 max-w-[45%] truncate font-mono text-[11px] text-content/40">
                      <MatchText
                        text={dir}
                        positions={dirPositions}
                        active={Boolean(query.trim())}
                      />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </SlidingMenuList>
        </div>
      )}
    </div>
  );
}
