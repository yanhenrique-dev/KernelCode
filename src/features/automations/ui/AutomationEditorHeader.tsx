import { useRef, useState } from "react";
import { LoaderCircle, MoreHorizontal, Play, Trash2 } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { useLocale } from "../../../shared/lib/locale";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import type { RecentProject } from "../../projects/model/recents";
import type { AutomationDraft } from "../model/automations";
import { PageTab, ToggleSwitch } from "./AutomationPrimitives";

const ACTION =
  "inline-flex items-center gap-1.5 rounded-md px-3 text-[12px] disabled:cursor-default disabled:opacity-40";
const ACTION_FILLED = `${ACTION} h-6.5 bg-content font-medium text-background-base hover:bg-content/80`;
const ACTION_OUTLINE = `${ACTION} h-7 border border-content/15 text-content/80 hover:border-content/30 hover:bg-content/10 hover:text-content`;

export function AutomationEditorHeader({
  draft,
  recents,
  saving,
  running,
  dirty,
  valid,
  settingsTabId,
  historyTabId,
  tabPanelId,
  historyAvailable,
  showingHistory,
  onTabChange,
  onChange,
  onClose,
  onRun,
  onDelete,
}: {
  draft: AutomationDraft;
  recents: RecentProject[];
  saving: boolean;
  running: boolean;
  dirty: boolean;
  valid: boolean;
  settingsTabId: string;
  historyTabId: string;
  tabPanelId: string;
  historyAvailable: boolean;
  showingHistory: boolean;
  onTabChange: (tab: "settings" | "history") => void;
  onChange: (draft: AutomationDraft) => void;
  onClose: () => void;
  onRun?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const update = <K extends keyof AutomationDraft>(
    key: K,
    value: AutomationDraft[K],
  ) => onChange({ ...draft, [key]: value });

  return (
    <div className="relative w-full shrink-0 border-b border-stroke">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 px-8 pt-5">
        <header className="flex flex-col gap-2.5">
          <div className="flex items-start gap-6">
            <input
              autoFocus
              aria-label={t("automations.name_label")}
              value={draft.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder={t("card.note.untitled")}
              className="min-w-0 flex-1 bg-transparent text-[20px] font-semibold leading-tight text-content outline-none placeholder:text-content/35"
            />
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {!draft.id || dirty ? (
                <button
                  type="button"
                  onClick={onClose}
                  className={ACTION_OUTLINE}
                >
                  {draft.id
                    ? t("automations.reset")
                    : t("settings.worktrees.cancel")}
                </button>
              ) : null}
              {onRun ? (
                <button
                  type="button"
                  onClick={onRun}
                  disabled={running}
                  className={ACTION_OUTLINE}
                >
                  {running ? (
                    <LoaderCircle
                      className="size-3.5 animate-spin"
                      aria-hidden
                    />
                  ) : (
                    <Play className="size-3.5" aria-hidden />
                  )}
                  {t("automations.run_now")}
                </button>
              ) : null}
              <button
                type="submit"
                disabled={!valid || saving || (!!draft.id && !dirty)}
                className={ACTION_FILLED}
              >
                {saving ? (
                  <LoaderCircle
                    className="size-3.5 animate-spin"
                    aria-hidden
                  />
                ) : null}
                {draft.id ? t("automations.save") : t("automations.create")}
              </button>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[12px] text-content/50">
            <ToggleSwitch
              label={t(
                draft.enabled
                  ? "automations.pause_automation"
                  : "automations.enable_automation",
              )}
              on={draft.enabled}
              onChange={(enabled) => update("enabled", enabled)}
              compact
            />
            <span className="shrink-0">
              {draft.enabled
                ? t("automations.active")
                : t("automations.inactive")}
            </span>
            <span
              aria-hidden
              className="h-3 ml-2 w-px shrink-0 bg-content/15"
            />
            <SearchableProjectPicker
              cwd={draft.cwd}
              recents={recents}
              onSelectProject={(cwd) =>
                onChange({ ...draft, cwd, sessionFolderId: "" })
              }
            />
            {onDelete ? (
              <>
                <span
                  aria-hidden
                  className="h-3 w-px shrink-0 bg-content/15"
                />
                <button
                  ref={menuButton}
                  type="button"
                  title={t("automations.actions")}
                  aria-label={t("automations.actions")}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                  className={`grid size-6.5 shrink-0 place-items-center rounded-md ${
                    menuOpen
                      ? "bg-selection text-content"
                      : "text-content/50 hover:bg-content/5 hover:text-content"
                  }`}
                >
                  <MoreHorizontal
                    className="size-3.5"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                </button>
                <Popover
                  open={menuOpen}
                  anchor={menuButton}
                  side="bottom"
                  align="start"
                  gap={4}
                  width={200}
                  constrainHeight={false}
                  role="menu"
                  aria-label={t("automations.actions")}
                  onDismiss={() => setMenuOpen(false)}
                  className="p-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete();
                    }}
                    className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-red-300/90 hover:bg-red-500/15"
                  >
                    <Trash2
                      className="size-3.5"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    {t("automations.delete")}
                  </button>
                </Popover>
              </>
            ) : null}
          </div>
        </header>
        {historyAvailable ? (
          <div
            role="tablist"
            aria-label={t("automations.view_aria")}
            className="flex h-9 items-stretch gap-4"
          >
            <PageTab
              id={settingsTabId}
              controls={tabPanelId}
              label={t("automations.tab_settings")}
              selected={!showingHistory}
              onSelect={() => onTabChange("settings")}
            />
            <PageTab
              id={historyTabId}
              controls={tabPanelId}
              label={t("automations.history")}
              selected={showingHistory}
              onSelect={() => onTabChange("history")}
            />
          </div>
        ) : (
          <div className="pb-5" />
        )}
      </div>
    </div>
  );
}
