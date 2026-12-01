import { Zap } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { OverlayNav } from "../../../shared/ui/OverlayNav";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import {
  AutomationsContent,
  type AutomationsContentProps,
} from "./AutomationsContent";

type Props = AutomationsContentProps & {
  tabbed?: boolean;
  besideRail?: boolean;
  onClose: () => void;
  onToggleSidebar?: () => void;
};

export function AutomationsView({
  tabbed = false,
  besideRail = false,
  cwd,
  scopeProject,
  recents,
  onClose,
  onToggleSidebar,
  onLaunch,
  onOpenSession,
}: Props) {
  const { t } = useLocale();
  return (
    <div
      role="region"
      aria-label={t("automations.title")}
      data-app-automations
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {!tabbed ? (
        <div
          data-app-view-header
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {besideRail ? null : (
            <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
            <Zap
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
              aria-hidden
            />
            <span className="min-w-0 truncate text-content">
              {t("automations.title")}
            </span>
          </div>
          <WindowControls />
        </div>
      ) : null}
      <AutomationsContent
        cwd={cwd}
        scopeProject={scopeProject}
        recents={recents}
        onLaunch={onLaunch}
        onOpenSession={onOpenSession}
      />
    </div>
  );
}
