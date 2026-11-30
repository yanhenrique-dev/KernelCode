import type { CSSProperties, ReactNode } from "react";
import { IconButton } from "../../../shared/ui/IconButton";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { useLocale } from "../../../shared/lib/locale";
import { PanelRightToggle } from "../../../shared/ui/icons";

const MIN_WIDTH = 340;
const DEFAULT_WIDTH = 400;
let rememberedWidth = DEFAULT_WIDTH;

/** The shared frame for a Mono's details and turn sidebars. */
export function MonoSidebar({
  open,
  kind,
  label,
  color,
  windowControls,
  children,
}: {
  open: boolean;
  kind: "details" | "sessions";
  label: string;
  color: string;
  windowControls?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLocale();
  // The overview hosts whole sessions and documents, so it may grow wide;
  // either way the chat keeps a good share.
  const maxWidth = () => Math.min(960, Math.round(window.innerWidth * 0.62));
  const resize = useDragResize({
    min: MIN_WIDTH,
    max: maxWidth,
    defaultWidth: DEFAULT_WIDTH,
    initial: rememberedWidth,
    direction: "left",
    onCommit: (width) => {
      rememberedWidth = width;
    },
  });
  return (
    <aside
      ref={resize.setPaneRef}
      aria-label={label}
      aria-hidden={!open || undefined}
      inert={!open || undefined}
      data-mono-details={kind === "details" ? "" : undefined}
      data-mono-sessions={kind === "sessions" ? "" : undefined}
      data-open={open}
      style={
        {
          "--mono-color": color,
          "--mono-window-controls-width": windowControls
            ? "calc(7.5rem + 1px)"
            : "0px",
        } as CSSProperties
      }
      className="mono-details-panel relative flex h-full min-h-0 shrink-0 flex-col border-l border-stroke font-sans"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("mono.sidebar.resize_aria")}
        aria-valuenow={resize.width}
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={maxWidth()}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.shiftKey ? 64 : 16;
          // The handle sits on the panel's left edge: left widens it.
          resize.setPaneWidth(
            resize.width + (event.key === "ArrowLeft" ? step : -step),
          );
        }}
        className={`absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${resize.dragging ? "bg-content/15" : "hover:bg-content/10"}`}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
      {windowControls ? (
        <div className="absolute right-0 top-0 z-30 h-10">{windowControls}</div>
      ) : null}
      {children}
    </aside>
  );
}

export function MonoSidebarHeader({
  title,
  heading,
  onClose,
  actions,
}: {
  title: string;
  /** Richer content in place of the plain title text. */
  heading?: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <header
      className="flex h-10 shrink-0 items-stretch border-b border-stroke"
      style={{ paddingRight: "var(--mono-window-controls-width)" }}
      data-tauri-drag-region="deep"
    >
      <h3 className="flex min-w-0 flex-1 items-center pl-4 text-[13px] font-medium text-content">
        {heading ?? title}
      </h3>
      <div className="flex shrink-0 items-center gap-0.5 px-3">
        {actions}
        <IconButton
          label={t("mono.sidebar.hide", { title: title.toLowerCase() })}
          active
          onClick={onClose}
        >
          <PanelRightToggle aria-hidden className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      </div>
    </header>
  );
}
