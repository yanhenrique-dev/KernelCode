import { CircleDot, GitPullRequest } from "../../../shared/ui/icons";
import {
  FilterMenuCheckItem,
  FilterMenuClearRow,
  FilterMenuSectionLabel,
} from "../../../shared/ui/FilterMenuParts";
import { type ReactNode } from "react";
import type { LocaleKey } from "../../../shared/lib/locale";
import type { InboxKind } from "../model/githubTasks";
import {
  DEFAULT_INBOX_FILTERS,
  hasActiveInboxFilters,
  isTrackerSource,
  type InboxFilters,
  type InboxSource,
  type InboxTimeFilter,
  type LinearProjectOption,
} from "../model/inboxFilters";
import type { JiraProject } from "../model/jira";
import type { LinearTeam } from "../model/linear";
import { useLocale } from "../../../shared/lib/locale";
import { Popover } from "../../../shared/ui/Popover";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";

export const INBOX_FILTER_MENU_WIDTH = 228;

type ProjectOption = {
  path: string;
  name: string;
  logoPath: string | null;
};

type Props = {
  x: number;
  y: number;
  projects: ProjectOption[];
  linearProjects: LinearProjectOption[];
  linearTeams: LinearTeam[];
  hiddenLinearTeamIds: string[];
  jiraProjects: JiraProject[];
  hiddenJiraProjectIds: string[];
  source: InboxSource;
  filters: InboxFilters;
  onChange: (filters: InboxFilters) => void;
  /** Shared with Settings → Inbox → Linear; narrows the fetch, not just the list. */
  onLinearTeamsChange: (ids: string[]) => void;
  /** Shared with Settings → Inbox → Jira; narrows the fetch, not just the list. */
  onJiraProjectsChange: (ids: string[]) => void;
  onClose: () => void;
};

const TIME_OPTIONS: { id: InboxTimeFilter; labelKey: LocaleKey }[] = [
  { id: "all", labelKey: "shell.filters.all_time" },
  { id: "today", labelKey: "shell.filters.today" },
  { id: "7d", labelKey: "shell.filters.last_7_days" },
  { id: "30d", labelKey: "shell.filters.last_30_days" },
];

const KIND_OPTIONS: {
  id: InboxKind;
  labelKey: LocaleKey;
  icon: ReactNode;
}[] = [
  {
    id: "issue",
    labelKey: "inbox.filter.issues",
    icon: <CircleDot className="size-3.5 shrink-0" strokeWidth={1.75} />,
  },
  {
    id: "pr",
    labelKey: "inbox.filter.pull_requests",
    icon: <GitPullRequest className="size-3.5 shrink-0" strokeWidth={1.75} />,
  },
];

export function InboxFiltersMenu({
  x,
  y,
  projects,
  linearProjects,
  linearTeams,
  hiddenLinearTeamIds,
  jiraProjects,
  hiddenJiraProjectIds,
  source,
  filters,
  onChange,
  onLinearTeamsChange,
  onJiraProjectsChange,
  onClose,
}: Props) {
  const { t } = useLocale();
  const hiddenProjects = new Set(filters.hiddenProjects);
  const hiddenLinearProjects = new Set(filters.hiddenLinearProjects);
  const hiddenTeams = new Set(hiddenLinearTeamIds);
  const hiddenKinds = new Set(filters.hiddenKinds);
  const teamsActive = source === "linear" && hiddenLinearTeamIds.length > 0;
  const hiddenJira = new Set(hiddenJiraProjectIds);
  const jiraProjectsActive =
    source === "jira" && hiddenJiraProjectIds.length > 0;
  const tracker = isTrackerSource(source);

  const toggleAssigned = () => {
    onChange({ ...filters, assignedToMe: !filters.assignedToMe });
  };

  const toggleKind = (kind: InboxKind) => {
    const next = new Set(hiddenKinds);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    onChange({ ...filters, hiddenKinds: [...next] });
  };

  const toggleProject = (path: string) => {
    const next = new Set(hiddenProjects);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    onChange({ ...filters, hiddenProjects: [...next] });
  };

  const toggleLinearTeam = (id: string) => {
    const next = new Set(hiddenTeams);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onLinearTeamsChange([...next]);
  };

  const toggleJiraProject = (id: string) => {
    const next = new Set(hiddenJira);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onJiraProjectsChange([...next]);
  };

  const toggleLinearProject = (id: string) => {
    const next = new Set(hiddenLinearProjects);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...filters, hiddenLinearProjects: [...next] });
  };

  const setTime = (time: InboxTimeFilter) => {
    onChange({ ...filters, time });
  };

  const toggleStatus = (key: keyof InboxFilters["status"]) => {
    onChange({
      ...filters,
      status: { ...filters.status, [key]: !filters.status[key] },
    });
  };

  return (
    <Popover
      anchor={{ x, y }}
      gap={0}
      width={INBOX_FILTER_MENU_WIDTH}
      maxHeight={480}
      onDismiss={onClose}
      role="menu"
      aria-label={t("inbox.list.filter")}
      onContextMenu={(event) => event.preventDefault()}
      className="overflow-y-auto overscroll-none p-1"
    >
      <FilterMenuCheckItem
        label={
          source === "gitlab" || source === "azuredevops"
            ? t("inbox.filter.attention")
            : t("inbox.filter.assigned")
        }
        checked={filters.assignedToMe}
        onClick={toggleAssigned}
      />

      <FilterMenuSectionLabel>{t("shell.filters.status")}</FilterMenuSectionLabel>
      <FilterMenuCheckItem
        label={t("inbox.filter.open")}
        checked={filters.status.open}
        onClick={() => toggleStatus("open")}
      />
      {!tracker ? (
        <FilterMenuCheckItem
          label={t("inbox.filter.draft")}
          checked={filters.status.draft}
          onClick={() => toggleStatus("draft")}
        />
      ) : null}
      <FilterMenuCheckItem
        label={t("inbox.filter.closed")}
        checked={filters.status.closed}
        onClick={() => toggleStatus("closed")}
      />
      {!tracker ? (
        <FilterMenuCheckItem
          label={t("inbox.filter.merged")}
          checked={filters.status.merged}
          onClick={() => toggleStatus("merged")}
        />
      ) : null}

      <FilterMenuSectionLabel>{t("shell.filters.time")}</FilterMenuSectionLabel>
      {TIME_OPTIONS.map((option) => (
        <FilterMenuCheckItem
          key={option.id}
          label={t(option.labelKey)}
          checked={filters.time === option.id}
          onClick={() => setTime(option.id)}
        />
      ))}

      {!tracker ? (
        <>
          <FilterMenuSectionLabel>{t("inbox.filter.type")}</FilterMenuSectionLabel>
          {KIND_OPTIONS.map((option) => (
            <FilterMenuCheckItem
              key={option.id}
              label={
                source === "gitlab" && option.id === "pr"
                  ? t("inbox.filter.merge_requests")
                  : t(option.labelKey)
              }
              checked={!hiddenKinds.has(option.id)}
              icon={option.icon}
              onClick={() => toggleKind(option.id)}
            />
          ))}
        </>
      ) : null}

      {source === "linear" && linearTeams.length > 0 ? (
        <>
          <FilterMenuSectionLabel>{t("inbox.filter.teams")}</FilterMenuSectionLabel>
          {linearTeams.map((team) => (
            <FilterMenuCheckItem
              key={team.id}
              label={team.name || team.key}
              checked={!hiddenTeams.has(team.id)}
              onClick={() => toggleLinearTeam(team.id)}
            />
          ))}
        </>
      ) : null}

      {source === "linear" && linearProjects.length > 0 ? (
        <>
          <FilterMenuSectionLabel>{t("inbox.filter.projects")}</FilterMenuSectionLabel>
          {linearProjects.map((project) => (
            <FilterMenuCheckItem
              key={project.id}
              label={project.name}
              checked={!hiddenLinearProjects.has(project.id)}
              onClick={() => toggleLinearProject(project.id)}
            />
          ))}
        </>
      ) : null}

      {source === "jira" && jiraProjects.length > 0 ? (
        <>
          <FilterMenuSectionLabel>{t("inbox.filter.projects")}</FilterMenuSectionLabel>
          {jiraProjects.map((project) => (
            <FilterMenuCheckItem
              key={project.id}
              label={project.name || project.key}
              checked={!hiddenJira.has(project.id)}
              onClick={() => toggleJiraProject(project.id)}
            />
          ))}
        </>
      ) : null}

      {!tracker &&
      !(
        (source === "gitlab" || source === "azuredevops") &&
        filters.assignedToMe
      ) &&
      projects.length > 0 ? (
        <>
          <FilterMenuSectionLabel>{t("inbox.filter.projects")}</FilterMenuSectionLabel>
          {projects.map((project) => (
            <FilterMenuCheckItem
              key={project.path}
              label={project.name}
              checked={!hiddenProjects.has(project.path)}
              icon={
                project.logoPath ? (
                  <ProjectLogoIcon
                    path={project.logoPath}
                    className="size-3.5 shrink-0 rounded-sm"
                    imageClassName="size-3.5"
                  />
                ) : undefined
              }
              onClick={() => toggleProject(project.path)}
            />
          ))}
        </>
      ) : null}

      {hasActiveInboxFilters(
        filters,
        source,
        hiddenLinearTeamIds,
        hiddenJiraProjectIds,
      ) ? (
        <FilterMenuClearRow
          label={t("shell.filters.clear")}
          onClick={() => {
            onChange(DEFAULT_INBOX_FILTERS);
            if (teamsActive) onLinearTeamsChange([]);
            if (jiraProjectsActive) onJiraProjectsChange([]);
          }}
        />
      ) : null}
    </Popover>
  );
}
