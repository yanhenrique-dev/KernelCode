import { useMemo } from "react";
import { LoaderCircle, Plus, Search } from "../../../shared/ui/icons";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useLocale } from "../../../shared/lib/locale";
import { projectKey, projectName } from "../../../shared/lib/paths";
import { useProjectAppearance } from "../../projects/hooks/useProjectAppearance";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { resolveTabGroupLabel } from "../../workspace/model/tabGroups";
import type { Automation } from "../model/automations";
import { AutomationCard } from "./AutomationBrowser";

export function AutomationsSidebar({
  automations,
  query,
  onQueryChange,
  loading,
  activeId,
  onCreate,
  onSelect,
  onToggle,
}: {
  automations: Automation[];
  query: string;
  onQueryChange: (query: string) => void;
  loading: boolean;
  activeId: string | null;
  onCreate: () => void;
  onSelect: (automation: Automation) => void;
  onToggle: (automation: Automation, enabled: boolean) => void;
}) {
  const { t } = useLocale();
  const logos = useTabGroupLogos();
  const { groupLabels, groupMascots, groupColors, groupCustomColors } =
    useProjectAppearance();
  const listLock = useLockOverscroll<HTMLDivElement>();
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return automations.filter((automation) => {
      if (!needle) return true;
      const project = resolveTabGroupLabel(
        projectKey(automation.cwd),
        groupLabels,
        projectName(automation.cwd),
      );
      return `${automation.name}\n${automation.prompt}\n${project}\n${automation.cwd}`
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [automations, groupLabels, query]);

  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-r border-stroke">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
        <label className="relative flex h-7 min-w-0 flex-1 items-center">
          <Search
            className="pointer-events-none absolute left-2 size-3 shrink-0 text-content/40"
            aria-hidden
          />
          <span className="sr-only">{t("automations.filter")}</span>
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t("automations.filter")}
            spellCheck={false}
            autoComplete="off"
            className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-[12px] outline-none placeholder:text-content/40"
          />
        </label>
        <button
          type="button"
          title={t("automations.new")}
          aria-label={t("automations.new")}
          onClick={onCreate}
          className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
        >
          <Plus className="size-3.5" strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <div
        ref={listLock}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none p-1.5"
      >
        {loading ? (
          <div className="grid place-items-center py-12 text-content/35">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          </div>
        ) : visible.length > 0 ? (
          <ul className="space-y-0.5">
            {visible.map((automation) => (
              <li key={automation.id}>
                <AutomationCard
                  automation={automation}
                  active={automation.id === activeId}
                  logos={logos}
                  labels={groupLabels}
                  mascots={groupMascots}
                  colors={groupColors}
                  customColors={groupCustomColors}
                  onSelect={() => onSelect(automation)}
                  onToggle={(enabled) => onToggle(automation, enabled)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-8 text-center text-[12px] text-content/45">
            {query.trim()
              ? t("automations.empty_no_match")
              : t("automations.empty_none")}
          </p>
        )}
      </div>
    </aside>
  );
}
