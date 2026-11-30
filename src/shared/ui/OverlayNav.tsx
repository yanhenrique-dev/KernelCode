import { useLocale } from "../lib/locale";
import { MOD } from "../lib/shortcutKeys";
import { IconButton } from "./IconButton";
import { ChevronLeft, PanelLeft } from "./icons";
import { sharedUiCopy } from "./uiCopy";

/** Back and sidebar toggles shared by the full-window app views. */
export function OverlayNav({
  onBack,
  onToggleSidebar,
}: {
  onBack?: () => void;
  onToggleSidebar?: () => void;
}) {
  const { t } = useLocale();
  const copy = sharedUiCopy(t);
  if (!onBack && !onToggleSidebar) return null;
  return (
    <div className="flex shrink-0 items-center px-1.5">
      {onBack ? (
        <IconButton
          label={copy.backKeys(`${MOD}[`)}
          onClick={onBack}
        >
          <ChevronLeft className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      ) : null}
      {onToggleSidebar ? (
        <IconButton
          label={copy.toggleSidebarKeys(`${MOD}B`)}
          onClick={onToggleSidebar}
        >
          <PanelLeft className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      ) : null}
    </div>
  );
}
