import { useEffect, useRef } from "react";
import { RefreshCw } from "../../../shared/ui/icons";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import { FileTypeIcon } from "./FileTypeIcon";
import { MatchText } from "../../../shared/ui/MatchText";
import type { RankedFile } from "../model/fileIndex";
import { useLocale } from "../../../shared/lib/locale";
import {
  relativePathParts,
  type RankedAction,
} from "./FilePickerSearch";

export function ActionList({
  actions,
  active,
  query,
  onActive,
  onRun,
}: {
  actions: RankedAction[];
  active: number;
  query: string;
  onActive: (index: number) => void;
  onRun: (action: RankedAction) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div
      ref={lockOverscroll}
      role="listbox"
      aria-label={t("picker.file.commands")}
      className="max-h-[min(380px,50vh)] overflow-y-auto overscroll-none px-1.5 pb-1.5"
    >
      <SlidingMenuList
        activeKey={active >= 0 ? String(active) : null}
        onActive={(index) => onActive(index)}
      >
        {actions.map((action, index) => {
          const highlighted = index === active;
          return (
            <button
              key={action.id}
              ref={highlighted ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={highlighted}
              data-menu-row={index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onRun(action)}
              className="relative z-10 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm leading-none text-content"
            >
              <RefreshCw
                className="size-4 shrink-0 text-content/50"
                strokeWidth={1.75}
              />
              <span className="min-w-0 flex-1 truncate">
                <MatchText
                  text={action.label}
                  positions={action.positions}
                  active={Boolean(query)}
                />
              </span>
              {action.hint ? (
                <kbd className="ml-auto shrink-0 rounded border border-content/10 bg-content/5 px-1.5 py-0.5 font-mono text-[10px] text-content/50">
                  {action.hint}
                </kbd>
              ) : null}
            </button>
          );
        })}
      </SlidingMenuList>
    </div>
  );
}

export function FileList({
  files,
  active,
  query,
  onActive,
  onPick,
}: {
  files: RankedFile[];
  active: number;
  query: string;
  onActive: (index: number) => void;
  onPick: (file: RankedFile) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div
      ref={lockOverscroll}
      role="listbox"
      aria-label={t("picker.file.files")}
      className="max-h-[min(380px,50vh)] overflow-y-auto overscroll-none px-1.5 pb-1.5"
    >
      <SlidingMenuList
        activeKey={active >= 0 ? String(active) : null}
        onActive={(index) => onActive(index)}
      >
        {files.map((file, index) => {
          const highlighted = index === active;
          const { dir, nameOffset, slash } = relativePathParts(file.relative);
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
              className="relative z-10 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm leading-none text-content"
            >
              <span className="shrink-0">
                <FileTypeIcon name={file.name} isDir={false} />
              </span>
              <span className="min-w-0 flex-1 truncate">
                <MatchText
                  text={file.name}
                  positions={file.positions
                    .filter((pos) => pos >= nameOffset)
                    .map((pos) => pos - nameOffset)}
                  active={Boolean(query.trim())}
                />
              </span>
              {dir ? (
                <span className="min-w-0 max-w-[45%] truncate font-mono text-[11px] text-content/40">
                  <MatchText
                    text={dir}
                    positions={file.positions.filter((pos) => pos < slash)}
                    active={Boolean(query.trim())}
                  />
                </span>
              ) : null}
            </button>
          );
        })}
      </SlidingMenuList>
    </div>
  );
}
