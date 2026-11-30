import { useEffect, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Search, FoldVertical, UnfoldVertical } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useMenuPointerIntent } from "../../../shared/hooks/useMenuPointerIntent";
import { LAYER } from "../../../shared/lib/layers";
import { useModelSource } from "./modelSource";
import type { HarnessId } from "../model/session";
import { hasLiveCatalog, type AgentModel } from "../model/models";
import {
  catalogFailureLabel,
  catalogStatus,
  getCatalogVersion,
  subscribeCatalog,
} from "../model/catalog";
import { refreshHarnessCatalogs } from "../../../integrations/harness/core/registry";
import { harnessUnavailableHint } from "../../../integrations/harness/core/availability";
import { nextAvailableIndex, type ModelSection } from "./modelSections";
import { ModelSectionList } from "./ModelList";

const MODEL_MENU_WIDTH = 440;
const MODEL_MENU_MAX_WIDTH = "min(560px, calc(100vw - 16px))";
export const SUBMENU_GAP = 8;


const MODEL_ROW_HEIGHT = 32;
const MODEL_SECTION_HEADER_HEIGHT = 28;
const MODEL_SEARCH_HEIGHT = 40;
const MODEL_MENU_MIN_ROWS = 5;

const MODEL_MENU_HEIGHT =
  MODEL_SEARCH_HEIGHT +
  MODEL_SECTION_HEADER_HEIGHT +
  MODEL_MENU_MIN_ROWS * MODEL_ROW_HEIGHT;
const MODEL_MENU_FRAME_HEIGHT = MODEL_MENU_HEIGHT + 2;
export function ModelFlyout({
  anchor,
  side = "right",
  autoFocusSearch = false,
  onDismiss,
  harness,
  sections,
  isExpanded,
  expandedRows,
  currentId,
  active,
  query,
  favorites,
  values,
  searchRef,
  onQuery,
  onToggleSection,
  activeRef,
  onMoveCursor,
  onPick,
  onToggleFavorite,
  allExpanded,
  onToggleAll,
}: {
  anchor: HTMLButtonElement | { current: HTMLButtonElement | null };
  side?: "right" | "top" | "bottom";
  autoFocusSearch?: boolean;
  onDismiss?: (reason: "outside" | "escape") => void;
  harness: HarnessId;
  sections: ModelSection[];
  isExpanded: (id: string) => boolean;
  expandedRows: AgentModel[];
  currentId: string;
  active: number;
  query: string;
  favorites: string[];
  values: Record<string, string>;
  searchRef: React.RefObject<HTMLInputElement | null>;
  onQuery: (query: string) => void;
  onToggleSection: (id: string) => void;
  activeRef: React.RefObject<HTMLButtonElement | null>;
  onMoveCursor: (index: number, byKeyboard: boolean) => void;
  onPick: (model: AgentModel) => void;
  onToggleFavorite: (id: string) => void;
  allExpanded: boolean;
  onToggleAll: () => void;
}) {
  const { t } = useLocale();
  const source = useModelSource();
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const activeRowModel = expandedRows[active];
  const activeHighlight =
    activeRowModel && source.available(activeRowModel.harness)
      ? String(active)
      : null;
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const listIntent = useMenuPointerIntent(list, (index) =>
    onMoveCursor(index, false),
  );

  useEffect(() => {
    if (!autoFocusSearch) return;
    const frame = requestAnimationFrame(() => {
      searchRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocusSearch, searchRef]);

  const moveWithinRows = (direction: 1 | -1) => {
    const next = nextAvailableIndex(expandedRows, active, direction, (item) =>
      source.available(item.harness),
    );
    if (next >= 0) onMoveCursor(next, true);
  };

  const pickActiveRow = () => {
    const item = expandedRows[active];
    if (item) onPick(item);
  };

  const onSearchKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      moveWithinRows(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveWithinRows(-1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      pickActiveRow();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.stopPropagation();
    }
  };

  const emptyLabel =
    query.trim() && sections.length === 0
      ? t("model.empty_search")
      : !source.available(harness)
        ? harnessUnavailableHint(harness, t)
        : sections.length === 0
          ? t("model.empty_available")
          : null;

  return (
    <Popover
      anchor={anchor}
      side={side}
      gap={side === "right" ? SUBMENU_GAP : undefined}
      width={MODEL_MENU_WIDTH}
      minHeight={MODEL_MENU_FRAME_HEIGHT}
      maxHeight={MODEL_MENU_FRAME_HEIGHT}
      layer={LAYER.submenu}
      role="dialog"
      aria-label={t("model.dialog")}
      onDismiss={onDismiss}
      onKeyDown={(event) => {
        // Type-to-search: printable keys land in the search field.
        if (focusSearchOnType(event, searchRef)) return;
        // Keyboard nav once focus leaves the search field (which stops its
        // own keys). Scoped to the list so section headers keep their buttons.
        if (
          !(event.target instanceof Element) ||
          !event.target.closest('[role="listbox"]')
        ) {
          return;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          moveWithinRows(event.key === "ArrowDown" ? 1 : -1);
          return;
        }
        if (event.key !== "Enter") return;
        // Favorite toggles keep native activation; model rows activate the
        // highlighted option so Enter never fires on a stale focused row.
        if (
          event.target instanceof HTMLButtonElement &&
          event.target.getAttribute("role") !== "option"
        ) {
          return;
        }
        event.preventDefault();
        pickActiveRow();
      }}
      data-model-picker
      style={{
        height: MODEL_MENU_HEIGHT,
        minHeight: MODEL_MENU_HEIGHT,
        maxHeight: MODEL_MENU_HEIGHT,
        maxWidth: MODEL_MENU_MAX_WIDTH,
      }}
      className="flex min-h-0 overflow-hidden font-sans"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-stroke px-3 py-2.5 text-content/50">
          <Search aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
          <input
            ref={searchRef}
            type="text"
            value={query}
            placeholder={t("model.search_ph")}
            aria-label={t("model.search_label")}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/40"
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={onSearchKey}
          />
          {/* With a search active the visible sections are filtered, so
              expand/collapse-all would act on a subset; disable it. */}
          <button
            type="button"
            aria-label={
              allExpanded
                ? t("model.sections.collapse")
                : t("model.sections.expand")
            }
            disabled={query.trim().length > 0}
            onClick={onToggleAll}
            className="shrink-0 rounded p-0.5 text-content/40 hover:bg-content/10 hover:text-content disabled:pointer-events-none disabled:opacity-30"
          >
            {allExpanded ? (
              <FoldVertical aria-hidden className="size-3.5" strokeWidth={1.75} />
            ) : (
              <UnfoldVertical aria-hidden className="size-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <CatalogNotice harness={harness} hasRows={expandedRows.length > 0} />

        <div
          ref={lockOverscroll}
          role="listbox"
          aria-label={t("model.dialog")}
          className="scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-none p-1"
        >
          {emptyLabel ? (
            <div className="px-2 py-3 text-[12px] text-content/50">
              {emptyLabel}
            </div>
          ) : (
            <div ref={setList} className="relative isolate" {...listIntent}>
              <SlidingMenuHighlight
                activeKey={activeHighlight}
                container={list}
              />
              <ModelSectionList
                sections={sections}
                currentId={currentId}
                activeIndex={active}
                favorites={favorites}
                values={values}
                isExpanded={isExpanded}
                onToggleSection={onToggleSection}
                onPick={onPick}
                onToggleFavorite={onToggleFavorite}
                activeRef={activeRef}
                emptyLabel={harnessUnavailableHint(harness, t)}
                available={source.available}
                unavailableHint={harnessUnavailableHint}
              />
            </div>
          )}
        </div>
      </div>
    </Popover>
  );
}

/**
 * Catalog probe line between the search field and the model list: "loading"
 * while the live fetch is inflight, and a failure alert with a retry button
 * once it fails. Rows may still come from the 6h cached catalog.
 */
export function CatalogNotice({
  harness,
  hasRows,
}: {
  harness: HarnessId;
  hasRows: boolean;
}) {
  const { t } = useLocale();
  const [retrying, setRetrying] = useState(false);
  useSyncExternalStore(
    subscribeCatalog,
    getCatalogVersion,
    getCatalogVersion,
  );
  const status = catalogStatus(harness);
  const live = hasLiveCatalog(harness);
  if (status.state === "loading" && !live) {
    return (
      <p className="shrink-0 border-b border-stroke px-3 py-2 text-[12px] text-content/50">
        {t("model.loading")}
      </p>
    );
  }
  if (status.state !== "failed" || !status.reason) return null;
  const reason = catalogFailureLabel(status.reason, t, harness);
  return (
    <div className="shrink-0 border-b border-stroke px-3 py-2">
      <p role="alert" className="text-[12px] text-amber-400/90">
        {t("model.catalog_unavailable", { reason })}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={retrying}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setRetrying(true);
            void refreshHarnessCatalogs([harness], { force: true }).finally(
              () => setRetrying(false),
            );
          }}
          className="rounded-md bg-selection px-2 py-1 text-[12px] text-content hover:bg-selection-hover disabled:cursor-default disabled:opacity-60"
        >
          {t("settings.providers.catalog.retry")}
        </button>
        {hasRows && !live ? (
          <p className="text-[12px] text-content/50">
            {t("model.catalog_reserve_hint")}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Printable keys open the search field; a single flag key is not a word's
 * first character but is not worth filtering either.
 */
export function focusSearchOnType(
  event: ReactKeyboardEvent<HTMLElement>,
  search: React.RefObject<HTMLInputElement | null>,
): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  const { target } = event;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return false;
  }
  if (event.key === " ") return false;
  if (event.key.length !== 1) return false;
  search.current?.focus();
  return true;
}
