import { useState, type ReactNode } from "react";
import {
  Clock,
  File,
  ListBullet,
  MessageMultiple,
} from "../../../shared/ui/icons";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { artifactLabel, type ArtifactCard } from "../../artifacts/data/artifacts";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import type {
  HarnessId,
  MonoSpawnedSession,
  Session,
} from "../../sessions/model/session";
import type { MonoLook } from "../model/mono";
import type { Habit } from "../model/monoHabits";
import { ArtifactIcon } from "../../artifacts/ui/ArtifactCard";
import { MonoSessionList } from "./MonoSessionList";
import { EmptyState } from "./monoPanelParts";
import { useLocale } from "../../../shared/lib/locale";
import type { SessionSidebarFilters } from "../../sessions/model/sessionFilters";
import type { SessionChangeTotals } from "../../sessions/ui/SessionReview";
import { MonoChangesView, type MonoChangesRequest } from "./MonoChangesView";
import { HabitsList, type HabitActions } from "./MonoHabits";
import type { MonoOverviewTab } from "./MonoOverviewHeader";

/** The conversation's recorded changes, reviewed and committed on their tab. */
export type MonoOverviewChanges = {
  sessionId: string;
  cwd: string;
  /** Null while the conversation has no changes. */
  totals: SessionChangeTotals | null;
  request: MonoChangesRequest;
  textHarness?: HarnessId;
  /** The projects the Mono works on. */
  projects: readonly string[];
};

/** The overview's body: the open tab, and the changes kept mounted beneath it. */
export function MonoOverviewContent({
  tab,
  tabLabel,
  agent,
  launches,
  sessions,
  history,
  query,
  filters,
  onOpenSession,
  habits,
  actions,
  onOpenHabit,
  documents,
  onOpenDocument,
  activity,
  changes,
}: {
  tab: MonoOverviewTab;
  tabLabel: string;
  agent: MonoLook;
  launches: readonly MonoSpawnedSession[];
  sessions: readonly Session[];
  history?: readonly SessionSummary[];
  query: string;
  filters: SessionSidebarFilters;
  onOpenSession: (sessionId: string) => void | Promise<void>;
  habits: Habit[] | undefined;
  actions: HabitActions;
  onOpenHabit: (id: string) => void;
  documents: readonly ArtifactCard[];
  onOpenDocument: (id: string) => void;
  activity?: ReactNode;
  changes?: MonoOverviewChanges;
}) {
  const { t } = useLocale();
  const lock = useLockOverscroll<HTMLDivElement>();
  // Once opened, the changes stay mounted so a commit draft survives a look
  // at another tab.
  const [changesVisited, setChangesVisited] = useState(tab === "changes");
  if (tab === "changes" && !changesVisited) setChangesVisited(true);
  return (
    <>
      {changes && changesVisited ? (
        <div
          role="tabpanel"
          aria-label={t("git.panel.title")}
          hidden={tab !== "changes"}
          className="flex min-h-0 flex-1 flex-col"
          data-mono-overview={tab === "changes" ? "changes" : undefined}
        >
          <MonoChangesView
            sessionId={changes.sessionId}
            cwd={changes.cwd}
            request={changes.request}
            textHarness={changes.textHarness}
            agentName={agent.name}
            attachedProjects={changes.projects}
          />
        </div>
      ) : null}
      <div
        ref={lock}
        role="tabpanel"
        aria-label={tabLabel}
        hidden={tab === "changes"}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none px-2 py-2"
        data-mono-overview={tab === "changes" ? undefined : tab}
      >
        {tab === "activity" ? (
          (activity ?? (
            <EmptyState icon={ListBullet}>
              {t("mono.overview.empty_activity", { name: agent.name })}
            </EmptyState>
          ))
        ) : tab === "sessions" ? (
          launches.length ? (
            // Cards carry their own inset; this lines their icons up with
            // the tabs above, as the habit and document rows do.
            <div className="-mx-0.5">
              <MonoSessionList
                agent={agent}
                launches={[...launches].reverse()}
                sessions={sessions}
                history={history}
                query={query}
                filters={filters}
                onOpenSession={onOpenSession}
              />
            </div>
          ) : (
            <EmptyState icon={MessageMultiple}>
              {t("mono.overview.empty_sessions", { name: agent.name })}
            </EmptyState>
          )
        ) : tab === "habits" ? (
          <HabitsList
            habits={habits}
            actions={actions}
            onOpen={onOpenHabit}
            empty={
              <EmptyState icon={Clock}>
                {t("mono.overview.empty_habits", { name: agent.name })}
              </EmptyState>
            }
          />
        ) : documents.length ? (
          <ul className="flex flex-col gap-px">
            {[...documents].reverse().map((card) => (
              <li key={card.id}>
                <DocumentRow card={card} onOpen={onOpenDocument} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={File}>
            {t("mono.overview.empty_documents", { name: agent.name })}
          </EmptyState>
        )}
      </div>
    </>
  );
}

/** A document it wrote, laid out like a habit; opens in the reader. */
function DocumentRow({
  card,
  onOpen,
}: {
  card: ArtifactCard;
  onOpen: (id: string) => void;
}) {
  const { t } = useLocale();
  const label = artifactLabel(card.kind, t);
  return (
    <button
      type="button"
      data-mono-document={card.id}
      aria-label={t("artifact.open_aria", { label: label.toLowerCase(), title: card.title })}
      onClick={() => onOpen(card.id)}
      className="flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-2 text-left hover:bg-content/5"
    >
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-md bg-content/6 text-content/60"
      >
        <ArtifactIcon kind={card.kind} className="size-3.5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[12px] leading-5 text-content/85">
          {card.title}
        </span>
        <span className="truncate text-[11px] leading-4 text-content/40">
          {card.summary || label}
        </span>
      </span>
    </button>
  );
}
