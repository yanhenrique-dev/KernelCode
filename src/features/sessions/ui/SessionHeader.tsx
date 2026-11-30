import type { PointerEvent as ReactPointerEvent } from "react";
import { MOD } from "../../../platform/tauri/platform";
import { useLocale } from "../../../shared/lib/locale";
import { GripVertical, X } from "../../../shared/ui/icons";

export function SessionHeader({
  session,
  layout,
  actions,
}: {
  session: { id: string; title: string };
  layout: { inSplit: boolean; focused: boolean };
  actions: {
    onClose: (sessionId: string) => void;
    onPaneDragStart?: (event: ReactPointerEvent<HTMLElement>) => void;
  };
}) {
  const { t } = useLocale();
  if (!layout.inSplit) return null;
  const { onPaneDragStart } = actions;

  return (
    <div
      data-split-header=""
      className={`flex h-9 shrink-0 touch-none items-center gap-1.5 border-b border-stroke px-2 select-none ${
        onPaneDragStart ? "cursor-grab active:cursor-grabbing" : ""
      }`}
      onPointerDown={(event) => {
        if (event.button !== 0 || !onPaneDragStart) return;
        if ((event.target as HTMLElement | null)?.closest("[data-no-drag]")) {
          return;
        }
        onPaneDragStart(event);
      }}
    >
      {onPaneDragStart ? (
        <GripVertical
          aria-hidden
          className="size-3.5 shrink-0 text-content/35"
          strokeWidth={1.75}
        />
      ) : null}
      <span
        className={`size-2 shrink-0 rounded-full ${
          layout.focused ? "bg-accent" : "bg-transparent"
        }`}
      />
      <span
        className="min-w-0 flex-1 truncate text-xs text-content"
        title={session.title}
      >
        {session.title}
      </span>
      <button
        type="button"
        title={t("session.pane.close_title", { mod: MOD })}
        aria-label={t("session.pane.close")}
        data-no-drag
        className="grid size-5 shrink-0 place-items-center rounded text-content/50 hover:bg-content/10 hover:text-content"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          actions.onClose(session.id);
        }}
      >
        <X aria-hidden className="size-3" strokeWidth={1.75} />
      </button>
    </div>
  );
}
