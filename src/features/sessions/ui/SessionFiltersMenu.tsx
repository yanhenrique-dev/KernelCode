import {
  FilterMenuCheckItem,
  FilterMenuClearRow,
  FilterMenuSectionLabel,
} from "../../../shared/ui/FilterMenuParts";
import { Popover } from "../../../shared/ui/Popover";
import {
  DEFAULT_SESSION_SIDEBAR_FILTERS,
  hasActiveSessionFilters,
  type SessionSidebarFilters,
  type SessionTimeFilter,
} from "../model/sessionFilters";
import { HARNESS_TITLE, type HarnessId } from "../model/session";
import { HarnessIcon } from "./HarnessIcon";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";

const MENU_WIDTH = 228;

type Props = {
  x: number;
  y: number;
  harnesses: HarnessId[];
  /** Offers launches since deleted, which only a Mono's sessions keep. */
  unavailableOption?: boolean;
  filters: SessionSidebarFilters;
  onChange: (filters: SessionSidebarFilters) => void;
  onClose: () => void;
};

const TIME_OPTIONS: { id: SessionTimeFilter; key: LocaleKey }[] = [
  { id: "all", key: "shell.filters.all_time" },
  { id: "today", key: "shell.filters.today" },
  { id: "7d", key: "shell.filters.last_7_days" },
  { id: "30d", key: "shell.filters.last_30_days" },
];

export function SessionFiltersMenu({
  x,
  y,
  harnesses,
  unavailableOption = false,
  filters,
  onChange,
  onClose,
}: Props) {
  const { t } = useLocale();
  const hiddenHarnesses = new Set(filters.hiddenHarnesses);

  const toggleHarness = (harness: HarnessId) => {
    const next = new Set(hiddenHarnesses);
    if (next.has(harness)) next.delete(harness);
    else next.add(harness);
    onChange({ ...filters, hiddenHarnesses: [...next] });
  };

  const setTime = (time: SessionTimeFilter) => {
    onChange({ ...filters, time });
  };

  const toggleStatus = (key: keyof SessionSidebarFilters["status"]) => {
    onChange({
      ...filters,
      status: { ...filters.status, [key]: !filters.status[key] },
    });
  };

  const toggleArchived = () => {
    onChange({ ...filters, showArchived: !filters.showArchived });
    onClose();
  };

  const toggleUnavailable = () => {
    onChange({ ...filters, showUnavailable: !filters.showUnavailable });
    onClose();
  };

  return (
    <Popover
      anchor={{ x, y }}
      gap={0}
      width={MENU_WIDTH}
      maxHeight={480}
      onDismiss={onClose}
      role="menu"
      aria-label={t("shell.filters.filter_sessions")}
      onContextMenu={(event) => event.preventDefault()}
      className="overflow-y-auto overscroll-none p-1"
    >
      <FilterMenuCheckItem
        label={t("shell.filters.archived")}
        checked={filters.showArchived}
        onClick={toggleArchived}
      />
      {unavailableOption ? (
        <FilterMenuCheckItem
          label={t("shell.filters.unavailable")}
          checked={!!filters.showUnavailable}
          onClick={toggleUnavailable}
        />
      ) : null}

      <FilterMenuSectionLabel>{t("shell.filters.status")}</FilterMenuSectionLabel>
      <FilterMenuCheckItem
        label={t("shell.project.working")}
        checked={filters.status.working}
        onClick={() => toggleStatus("working")}
      />
      <FilterMenuCheckItem
        label={t("shell.sidebar.status.needs_approval")}
        checked={filters.status.needsApproval}
        onClick={() => toggleStatus("needsApproval")}
      />
      <FilterMenuCheckItem
        label={t("shell.sidebar.status.done")}
        checked={filters.status.done}
        onClick={() => toggleStatus("done")}
      />

      <FilterMenuSectionLabel>{t("shell.filters.time")}</FilterMenuSectionLabel>
      {TIME_OPTIONS.map((option) => (
        <FilterMenuCheckItem
          key={option.id}
          label={t(option.key)}
          checked={filters.time === option.id}
          onClick={() => setTime(option.id)}
        />
      ))}

      {harnesses.length > 0 ? (
        <>
          <FilterMenuSectionLabel>{t("shell.filters.provider")}</FilterMenuSectionLabel>
          {harnesses.map((harness) => (
            <FilterMenuCheckItem
              key={harness}
              label={HARNESS_TITLE[harness]}
              checked={!hiddenHarnesses.has(harness)}
              icon={
                <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
              }
              onClick={() => toggleHarness(harness)}
            />
          ))}
        </>
      ) : null}

      {hasActiveSessionFilters(filters) ? (
        <FilterMenuClearRow
          label={t("shell.filters.clear")}
          onClick={() => onChange(DEFAULT_SESSION_SIDEBAR_FILTERS)}
        />
      ) : null}
    </Popover>
  );
}
