import {
  ChevronLeft,
  ChevronRight,
  Code,
  DashboardSquare,
  PanelLeft,
  Settings,
} from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { IconButton } from "../../shared/ui/IconButton";
import { MOD } from "../../platform/tauri/platform";

/** Chrome shared by the title bar and the rails that can replace it. */
export function DevModeLabel() {
  const { t } = useLocale();
  if (!import.meta.env.DEV) return null;
  return (
    <span
      title={t("shell.title.development_build")}
      className="mr-1 min-w-0 truncate rounded-md bg-skill/15 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-skill"
    >
      {t("shell.title.development")}
    </span>
  );
}

/** The Development badge as an icon, for the inset title bar. */
export function DevModeIcon() {
  const { t } = useLocale();
  if (!import.meta.env.DEV) return null;
  return (
    <span
      title={t("shell.title.development_build")}
      aria-label={t("shell.title.development_build")}
      role="img"
      className="grid size-6 shrink-0 place-items-center text-skill"
    >
      <Code className="size-3.5" strokeWidth={1.75} />
    </span>
  );
}

/** Flex spacer that keeps the Development badge next to the visit arrows. */
export function DevModeSlot() {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-end">
      <DevModeLabel />
    </div>
  );
}

export function TabVisitNav({
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onTogglePanel,
  panelActive = false,
  panelLabel,
}: {
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onTogglePanel?: () => void;
  panelActive?: boolean;
  panelLabel?: string;
}) {
  const { t } = useLocale();
  const panelLabelText = panelLabel ?? t("shell.title.toggle_projects");
  return (
    <div className="flex shrink-0 items-center">
      <IconButton
        label={t("shell.titlebar.back_keys", { keys: `${MOD}[` })}
        disabled={!canGoBack}
        onClick={onGoBack}
      >
        <ChevronLeft className="size-3.5" strokeWidth={1.75} />
      </IconButton>
      <IconButton
        label={t("shell.titlebar.forward_keys", { keys: `${MOD}]` })}
        disabled={!canGoForward}
        onClick={onGoForward}
      >
        <ChevronRight className="size-3.5" strokeWidth={1.75} />
      </IconButton>
      {onTogglePanel ? (
        <IconButton
          label={panelLabelText}
          active={panelActive}
          onClick={onTogglePanel}
        >
          <PanelLeft className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      ) : null}
    </div>
  );
}

/** A Mono's overview toggle and settings, beside its conversation. */
export function MonoViewActions({
  name,
  overviewOpen,
  onToggleOverview,
  onOpenSettings,
  className = "",
}: {
  name: string;
  overviewOpen: boolean;
  onToggleOverview?: () => void;
  onOpenSettings?: () => void;
  className?: string;
}) {
  const { t } = useLocale();
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      {onToggleOverview ? (
        <button
          type="button"
          aria-pressed={overviewOpen}
          title={overviewOpen ? t("shell.title.hide_overview") : t("shell.title.show_overview")}
          data-tauri-drag-region="false"
          onClick={onToggleOverview}
          className={`flex h-6 items-center gap-1.5 rounded-md px-2 text-[12px] ${
            overviewOpen
              ? "bg-content/10 text-content"
              : "bg-content/5 text-content/70 hover:bg-content/8 hover:text-content"
          }`}
        >
          <DashboardSquare className="size-3.5" strokeWidth={1.75} />
          {t("shell.title.overview")}
        </button>
      ) : null}
      {onOpenSettings ? (
        <IconButton
          label={t("shell.title.mono_settings", { name })}
          onClick={onOpenSettings}
        >
          <Settings className="size-3.5" strokeWidth={1.75} />
        </IconButton>
      ) : null}
    </div>
  );
}
