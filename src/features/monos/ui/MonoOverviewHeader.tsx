import { useRef } from "react";
import { IconButton } from "../../../shared/ui/IconButton";
import {
  Clock,
  File,
  FileDiff,
  ListBullet,
  MessageMultiple,
  Plus,
} from "../../../shared/ui/icons";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { HABITS_MAX } from "../model/monoHabits";
import { MonoSidebarHeader } from "./MonoSidebar";

export type MonoOverviewTab =
  "activity" | "sessions" | "habits" | "documents" | "changes";

type TabId = Exclude<MonoOverviewTab, "activity">;

export type MonoOverviewCounts = Record<TabId, number | undefined>;

// Activity sits apart, beside the panel toggle, since it follows the chat.
const TABS: {
  id: TabId;
  labelKey: LocaleKey;
  icon: typeof Clock;
}[] = [
  {
    id: "sessions",
    labelKey: "shell.sidebar.sessions",
    icon: MessageMultiple,
  },
  { id: "documents", labelKey: "mono.docs.tab", icon: File },
  { id: "habits", labelKey: "mono.habit.tab", icon: Clock },
  {
    id: "changes",
    labelKey: "shell.sidebar.changes",
    icon: FileDiff,
  },
];

/** The tab a panel shows, with Activity treated as the one outside `TABS`. */
export function overviewTabLabelKey(tab: MonoOverviewTab): LocaleKey {
  return tab === "activity"
    ? "inbox.comments.activity"
    : // Activity is the only tab outside TABS, handled above.
      (TABS.find((entry) => entry.id === tab)?.labelKey ??
        "shell.title.overview");
}

/** The overview's header: its tabs, the add-habit action and the close button. */
export function MonoOverviewHeader({
  tab,
  counts,
  habitsCount,
  onNewHabit,
  onTabChange,
  onClose,
}: {
  tab: MonoOverviewTab;
  counts: MonoOverviewCounts;
  habitsCount: number | undefined;
  onNewHabit: () => void;
  onTabChange: (tab: MonoOverviewTab) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  // The activity button toggles back to the tab it was opened from.
  const lastTab = useRef<MonoOverviewTab>(
    tab === "activity" ? "sessions" : tab,
  );
  if (tab !== "activity") lastTab.current = tab;
  const habitsFull = habitsCount === undefined || habitsCount >= HABITS_MAX;
  return (
    <MonoSidebarHeader
      title={t("shell.title.overview")}
      heading={<OverviewTabs tab={tab} counts={counts} onChange={onTabChange} />}
      onClose={onClose}
      actions={
        <>
          {tab === "habits" ? (
            <IconButton
              label={
                habitsCount !== undefined && habitsCount >= HABITS_MAX
                  ? t("mono.habit.max_selected", { max: HABITS_MAX })
                  : t("mono.habit.new")
              }
              disabled={habitsFull}
              onClick={onNewHabit}
            >
              <Plus aria-hidden className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          ) : null}
          <TabButton
            label={t("inbox.comments.activity")}
            icon={ListBullet}
            selected={tab === "activity"}
            aria-label={
              tab === "activity"
                ? t("mono.overview.hide_activity")
                : t("mono.overview.show_activity")
            }
            aria-pressed={tab === "activity"}
            onClick={() =>
              onTabChange(tab === "activity" ? lastTab.current : "activity")
            }
          />
        </>
      }
    />
  );
}

/**
 * The overview's tabs: the open one names itself and how many it holds, the
 * others are just their icons.
 */
function OverviewTabs({
  tab,
  counts,
  onChange,
}: {
  tab: MonoOverviewTab;
  counts: MonoOverviewCounts;
  onChange: (tab: MonoOverviewTab) => void;
}) {
  const { t } = useLocale();
  return (
    <div
      role="tablist"
      aria-label={t("shell.title.overview")}
      className="-ml-2 flex items-center gap-0.5"
    >
      {TABS.map(({ id, labelKey, icon }) => {
        const selected = id === tab;
        return (
          <TabButton
            key={id}
            label={t(labelKey)}
            icon={icon}
            selected={selected}
            count={counts[id]}
            // Folded tabs dot their icon, as the rail does, when they hold
            // something new.
            dot={id === "changes" && !selected && !!counts[id]}
            role="tab"
            aria-selected={selected}
            aria-label={t(labelKey)}
            onClick={() => onChange(id)}
          />
        );
      })}
    </div>
  );
}

/**
 * An icon that, while selected, opens out into its name and count, and folds
 * back into the icon when it is not.
 */
function TabButton({
  label,
  icon: Icon,
  selected,
  count,
  dot = false,
  onClick,
  ...aria
}: {
  label: string;
  icon: typeof Clock;
  selected: boolean;
  count?: number;
  dot?: boolean;
  onClick: () => void;
  role?: "tab";
  "aria-selected"?: boolean;
  "aria-pressed"?: boolean;
  "aria-label": string;
}) {
  return (
    <button
      type="button"
      {...aria}
      title={aria["aria-label"]}
      data-tauri-drag-region="false"
      onClick={onClick}
      className={`flex h-6 items-center rounded-md px-2 text-[12px] transition-colors duration-200 ${
        selected
          ? "bg-content/8 text-content"
          : "text-content/45 hover:bg-content/5 hover:text-content/80"
      }`}
    >
      {dot ? (
        <span className="relative grid shrink-0" data-changes-dot>
          <Icon
            className="overview-tab-icon-with-dot size-3.5"
            strokeWidth={1.75}
          />
          <span
            aria-hidden
            className="absolute -top-0.5 left-2.5 size-1.5 rounded-full bg-accent"
          />
        </span>
      ) : (
        <Icon className="size-3.5 shrink-0" strokeWidth={1.75} />
      )}
      <span
        aria-hidden={!selected}
        data-tab-label={selected ? "open" : "closed"}
        className={`grid transition-[grid-template-columns,opacity] duration-200 ease-out motion-reduce:transition-none ${
          selected ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0"
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
          <span className="pl-1.5">{label}</span>
          {count ? (
            <span className="min-w-4 rounded bg-accent px-1 text-center text-[10px] font-medium leading-4 tabular-nums text-white">
              {count}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
