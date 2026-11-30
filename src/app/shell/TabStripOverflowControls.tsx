import { ChevronLeft, ChevronRight, Plus } from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { MOD } from "../../platform/tauri/platform";

function TabStripChevron({
  side,
  onClick,
}: {
  side: "left" | "right";
  onClick: () => void;
}) {
  const { t } = useLocale();
  const label =
    side === "left"
      ? t("shell.title.scroll_tabs_left")
      : t("shell.title.scroll_tabs_right");
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      data-tauri-drag-region="false"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
      className={`absolute top-1/2 z-40 grid size-6.5 -translate-y-1/2 place-items-center rounded-md bg-content/10 backdrop-blur-xl text-content/70 hover:bg-content/15 hover:text-content ${
        side === "left" ? "left-1" : "right-1"
      }`}
    >
      <Icon className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}

/** The scroll chevrons shown on the tab-strip edges that still overflow. */
export function TabStripChevrons({
  overflow,
  onScroll,
}: {
  overflow: { left: boolean; right: boolean };
  onScroll: (direction: -1 | 1) => void;
}) {
  return (
    <>
      {overflow.left ? (
        <TabStripChevron side="left" onClick={() => onScroll(-1)} />
      ) : null}
      {overflow.right ? (
        <TabStripChevron side="right" onClick={() => onScroll(1)} />
      ) : null}
    </>
  );
}

/** The inset `+` that opens a new session beside the tabs. */
export function TabStripNewSessionButton({
  onClick,
}: {
  onClick: () => void;
}) {
  const { t } = useLocale();
  const label = t("shell.titlebar.new_session_keys", { keys: `${MOD}T` });
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      data-tauri-drag-region="false"
      onClick={onClick}
      className="ml-0.5 grid size-7.5 shrink-0 cursor-default place-items-center rounded-md bg-content/4 text-content/50 opacity-65 hover:bg-content/7 hover:text-content hover:opacity-100 focus-visible:opacity-100"
    >
      <Plus className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}
