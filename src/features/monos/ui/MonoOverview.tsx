import type { ReactNode } from "react";
import type { ArtifactCard } from "../../artifacts/data/artifacts";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import {
  HARNESSES,
  type MonoSpawnedSession,
  type Session,
} from "../../sessions/model/session";
import type { MonoLook, MonoState } from "../model/mono";
import { habitActions, useHabits } from "./MonoHabits";
import type { ShownMonoSession } from "./MonoSessionList";
import { useLocale } from "../../../shared/lib/locale";
import { PanelStack } from "./PanelStack";
import { MonoSidebar } from "./MonoSidebar";
import {
  MonoOverviewHeader,
  overviewTabLabelKey,
  type MonoOverviewTab,
} from "./MonoOverviewHeader";
import { MonoOverviewSearchBar } from "./MonoOverviewSearchBar";
import {
  MonoOverviewContent,
  type MonoOverviewChanges,
} from "./MonoOverviewContent";
import { useMonoOverviewNavigation } from "./useMonoOverviewNavigation";

export type { MonoOverviewTab } from "./MonoOverviewHeader";
/** The conversation's recorded changes, reviewed and committed on their tab. */
export type { MonoOverviewChanges } from "./MonoOverviewContent";

type Props = {
  open: boolean;
  monoId: string;
  /** Its conversation's folder, which habits run in. */
  cwd: string;
  agent: MonoLook;
  state: MonoState;
  /** Every session it has started, oldest first. */
  launches: readonly MonoSpawnedSession[];
  sessions: readonly Session[];
  history?: readonly SessionSummary[];
  /** Documents it has written, oldest first. */
  documents: readonly ArtifactCard[];
  changes?: MonoOverviewChanges;
  /** The steps of the turn picked from the chat, if one is. */
  activity?: ReactNode;
  tab: MonoOverviewTab;
  onTabChange: (tab: MonoOverviewTab) => void;
  onOpenSession: (sessionId: string) => void | Promise<void>;
  /** A session it started, open over the list until Back. */
  shownSession?: ShownMonoSession;
  onBackFromSession?: () => void;
  onOpenSessionInWorkspace?: (sessionId: string) => void | Promise<void>;
  /** A document it wrote, open over the list until Back. */
  shownDocumentId?: string;
  onBackFromDocument?: () => void;
  onOpenFile?: (path: string) => void;
  onOpenDocument: (id: string) => void;
  onClose: () => void;
  windowControls?: ReactNode;
};

/**
 * The Mono's work at a glance: the sessions it started, its habits and the
 * documents it wrote. Who it is and how it works live in its settings.
 */
export function MonoOverview({
  open,
  monoId,
  cwd,
  agent,
  state,
  launches,
  sessions,
  history,
  documents,
  changes,
  activity,
  tab,
  onTabChange,
  onOpenSession,
  shownSession,
  onBackFromSession = () => {},
  onOpenSessionInWorkspace = () => {},
  shownDocumentId,
  onBackFromDocument = () => {},
  onOpenFile,
  onOpenDocument,
  onClose,
  windowControls,
}: Props) {
  const { t } = useLocale();
  const habits = useHabits(monoId, state.status);
  const actions = habitActions(monoId);
  const { pages, query, setQuery, filters, setFilters, push } =
    useMonoOverviewNavigation({
      monoId,
      cwd,
      color: agent.color,
      habits,
      actions,
      shownSession,
      onBackFromSession,
      onOpenSessionInWorkspace,
      shownDocumentId,
      onBackFromDocument,
      onOpenFile,
      onClose,
    });

  const counts = {
    sessions: launches.length,
    habits: habits?.length,
    documents: documents.length,
    changes: changes?.totals?.files,
  };

  return (
    <MonoSidebar
      open={open}
      kind="details"
      label={t("mono.overview.sidebar_aria", { name: agent.name })}
      color={agent.color}
      windowControls={windowControls}
    >
      <PanelStack pages={pages}>
        {/* Pages replace this header too, keeping their back button at the top. */}
        <MonoOverviewHeader
          tab={tab}
          counts={counts}
          habitsCount={habits?.length}
          onNewHabit={() => push({ kind: "new-habit" })}
          onTabChange={onTabChange}
          onClose={onClose}
        />
        {tab === "sessions" && launches.length ? (
          <MonoOverviewSearchBar
            query={query}
            onQueryChange={setQuery}
            filters={filters}
            onFiltersChange={setFilters}
            harnesses={HARNESSES.filter((harness) =>
              launches.some((launch) => launch.harness === harness),
            )}
          />
        ) : null}
        <MonoOverviewContent
          tab={tab}
          tabLabel={t(overviewTabLabelKey(tab))}
          agent={agent}
          launches={launches}
          sessions={sessions}
          history={history}
          query={query}
          filters={filters}
          onOpenSession={onOpenSession}
          habits={habits}
          actions={actions}
          onOpenHabit={(id) => push({ kind: "habit", id })}
          documents={documents}
          onOpenDocument={onOpenDocument}
          activity={activity}
          changes={changes}
        />
      </PanelStack>
    </MonoSidebar>
  );
}
