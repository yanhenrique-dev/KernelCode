import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Search } from "../../../shared/ui/icons";
import { Popover, type PopoverAnchor } from "../../../shared/ui/Popover";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import { useLocale } from "../../../shared/lib/locale";
import type { RecentProject } from "../model/recents";
import type { PickerMonos } from "./ProjectPickerTypes";
import {
  PickerEmptyState,
  PickerFooterActions,
  PickerMonoRow,
  PickerProjectRow,
} from "./ProjectPickerRows";
import { useProjectPickerResults } from "./useProjectPickerResults";

type Props = {
  anchor: PopoverAnchor;
  projects: readonly RecentProject[];
  currentProject?: string;
  onDismiss: () => void;
  onSelectProject: (path: string) => void;
  onOpenProject?: () => void;
  onProjectContextMenu?: (
    path: string,
    x: number,
    y: number,
    trigger: HTMLElement | null,
  ) => void;
  projectMenuActive?: boolean;
  monos?: PickerMonos;
  label?: string;
  emptyMessage?: string;
  /** A flyout off another menu opens beside it, and that menu owns outside
   * clicks for both. */
  flyout?: { layer: number; attributes?: Record<`data-${string}`, boolean> };
};

/** Shared searchable project menu for switching projects or adding them to a Mono. */
export function ProjectPickerPopover({
  anchor,
  projects,
  currentProject,
  onDismiss,
  onSelectProject,
  onOpenProject,
  onProjectContextMenu,
  projectMenuActive = false,
  monos,
  label,
  emptyMessage,
  flyout,
}: Props) {
  const { t } = useLocale();
  const labelText = label ?? t("picker.project.title");
  const emptyMessageText = emptyMessage ?? t("picker.project.empty");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [listContent, setListContent] = useState<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { isCurrent, filteredMonos, projectRows } = useProjectPickerResults({
    projects,
    currentProject,
    monos,
    query,
  });

  useEffect(() => {
    searchRef.current?.focus();
    const frame = window.requestAnimationFrame(() => {
      searchRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const pickProject = (path: string) => {
    onDismiss();
    if (!isCurrent(path)) onSelectProject(path);
  };

  const pickMono = (monoId: string) => {
    onDismiss();
    monos?.onOpen(monoId);
  };

  /** Keyboard rows: the Monos, then the projects. */
  const rowCount = filteredMonos.length + projectRows.length;
  const activeRowKey = active < rowCount ? String(active) : null;
  const pickRow = (index: number) => {
    if (index < filteredMonos.length) pickMono(filteredMonos[index].id);
    else {
      const row = projectRows[index - filteredMonos.length];
      if (row) pickProject(row.project.path);
    }
  };
  const listIntent = useMenuPointerIntent(listContent, setActive);

  const onPickerKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const target = event.target;
    const rows =
      listRef.current?.querySelectorAll<HTMLElement>("[data-menu-row]");
    if (
      onProjectContextMenu &&
      rows &&
      (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
    ) {
      // A Tab-focused row opens its own menu; the search input opens the highlighted one.
      const index =
        target instanceof HTMLInputElement
          ? active
          : target instanceof HTMLElement
            ? Array.from(rows).indexOf(target)
            : -1;
      const row = projectRows[index - filteredMonos.length];
      const element = rows[index];
      if (!row || !element) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      onProjectContextMenu(
        row.project.path,
        rect.left,
        rect.bottom,
        searchRef.current,
      );
      return;
    }
    if (!(target instanceof HTMLInputElement)) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (rowCount === 0) return;
      setActive((index) => Math.min(rowCount - 1, index + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === "Enter") {
      if (active >= rowCount) return;
      event.preventDefault();
      pickRow(active);
    }
  };

  return (
    <Popover
      anchor={anchor}
      side={flyout ? "right" : "bottom"}
      align="start"
      gap={flyout ? -4 : 4}
      width={286}
      maxHeight={380}
      layer={flyout?.layer}
      {...flyout?.attributes}
      role="dialog"
      aria-label={labelText}
      onDismiss={projectMenuActive || flyout ? undefined : onDismiss}
      onKeyDown={onPickerKeyDown}
      className="flex flex-col overflow-hidden"
    >
      <label className="flex h-11 shrink-0 items-center gap-2.5 border-b border-stroke px-3 text-content/45 focus-within:text-content/70">
        <Search aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
        <span className="sr-only">{t("picker.project.search_aria")}</span>
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          placeholder={
            monos?.items.length
              ? t("picker.project.search_ph")
              : t("picker.project.search_ph_projects")
          }
          className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/35"
        />
      </label>
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none p-1.5"
      >
        <div ref={setListContent} className="relative isolate" {...listIntent}>
          <SlidingMenuHighlight
            activeKey={activeRowKey}
            container={listContent}
          />
          {filteredMonos.map((mono, index) => (
            <PickerMonoRow
              key={`mono:${mono.id}`}
              mono={mono}
              index={index}
              active={active === index}
              current={mono.id === monos?.activeId}
              onPick={() => pickMono(mono.id)}
            />
          ))}
          {projectRows.length > 0 ? (
            projectRows.map((row, projectIndex) => {
              const index = filteredMonos.length + projectIndex;
              return (
                <PickerProjectRow
                  key={row.project.path}
                  row={row}
                  index={index}
                  active={active === index}
                  onPick={() => pickProject(row.project.path)}
                  onContextMenu={
                    onProjectContextMenu
                      ? (event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onProjectContextMenu(
                            row.project.path,
                            event.clientX,
                            event.clientY,
                            searchRef.current,
                          );
                        }
                      : undefined
                  }
                />
              );
            })
          ) : filteredMonos.length ? null : (
            <PickerEmptyState message={emptyMessageText} />
          )}
        </div>
      </div>
      {onOpenProject || monos?.onCreate ? (
        <PickerFooterActions
          monos={monos}
          onOpenProject={onOpenProject}
          onDismiss={onDismiss}
        />
      ) : null}
    </Popover>
  );
}
