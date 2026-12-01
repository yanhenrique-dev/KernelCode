import {
  GitCompare,
  Terminal,
  X,
} from "../../../shared/ui/icons";
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { TabLabel } from "../../../shared/ui/TabLabel";
import {
  isAgentTab,
  isChangesTab,
  isCommitTab,
  isReviewTab,
  isTerminalTab,
  type FilePaneTab,
} from "../model/layout";
import { appendProblems } from "./SurfaceTabsPresentation";
import type { SurfaceTabPresentation } from "./SurfaceTabsTypes";

type Props = {
  file: FilePaneTab;
  active: boolean;
  dirty: boolean;
  errors: number;
  closing: boolean;
  opening: boolean;
  presentation: SurfaceTabPresentation;
  tabRef: (node: HTMLDivElement | null) => void;
  onActivate: () => void;
  onSelect: () => void;
  onPointerDrag: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onContextMenu: (x: number, y: number) => void;
  onClose: () => void;
  onPin?: () => void;
};

export function SurfaceTabItem({
  file,
  active,
  dirty,
  errors,
  closing,
  opening,
  presentation,
  tabRef,
  onActivate,
  onSelect,
  onPointerDrag,
  onContextMenu,
  onClose,
  onPin,
}: Props) {
  const { t } = useLocale();
  const { label, iconName, tooltip } = presentation;
  const changes = isChangesTab(file);
  const commit = isCommitTab(file);
  const review = isReviewTab(file) && !changes;
  const terminal = isTerminalTab(file);
  const agent = isAgentTab(file) ? file.agent : null;

  const contextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (closing) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect();
    onContextMenu(event.clientX, event.clientY);
  };

  return (
    <div
      ref={tabRef}
      className={
        closing || opening
          ? "tab-motion group relative flex h-full w-full min-w-0 overflow-hidden items-center"
          : "reorder-item tab-motion group relative flex h-full w-56 min-w-28 shrink touch-none items-center"
      }
      data-tab-slot-id={closing ? undefined : file.id}
      onMouseDownCapture={(event) => {
        if (closing) return;
        if (event.button === 1) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (closing || event.button !== 1) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onPointerDown={(event) => {
        if (closing) return;
        if (event.button !== 0) return;
        if (
          event.target instanceof Element &&
          event.target.closest("[data-no-drag]")
        ) {
          return;
        }
        onPointerDrag(event);
      }}
      onContextMenu={contextMenu}
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        title={appendProblems(tooltip, errors, t)}
        onClick={onActivate}
        onDoubleClick={onPin}
        className={`relative flex h-7.5 min-w-0 flex-1 cursor-default items-center gap-1.5 self-center rounded-md px-2 pr-7 text-left text-[13px] ${
          active
            ? "bg-selection text-content"
            : "text-content/50 hover:bg-content/5 hover:text-content"
        }`}
      >
        {terminal ? (
          <Terminal aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
        ) : agent ? (
          <HarnessIcon
            harness={agent.harness}
            className="size-3.5 shrink-0"
          />
        ) : changes || commit || review ? (
          <GitCompare
            aria-hidden
            className="size-3.5 shrink-0"
            strokeWidth={1.75}
          />
        ) : (
          <FileTypeIcon name={iconName} isDir={false} size={14} />
        )}
        <TabLabel
          className={`flex-1 ${file.preview ? "italic" : ""} ${
            errors
              ? active
                ? "text-red-400"
                : "text-red-400/75 group-hover:text-red-400"
              : ""
          }`}
        >
          {label}
        </TabLabel>
        {dirty ? (
          <span
            className="size-1.5 shrink-0 rounded-full bg-content/70"
            title={t("menu.tab.unsaved")}
            aria-label={t("menu.tab.unsaved")}
          />
        ) : null}
      </button>
      <button
        type="button"
        title={t("menu.tab.close_named", { label })}
        aria-label={t("menu.tab.close_named", { label })}
        data-no-drag
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        className={`absolute right-1 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-content/50 hover:bg-content/10 hover:text-content ${
          active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <X aria-hidden className="size-3" strokeWidth={1.75} />
      </button>
    </div>
  );
}
