import { useEffect, useState } from "react";
import { ArtifactReader } from "../../artifacts/ui/ArtifactPanel";
import {
  DEFAULT_SESSION_SIDEBAR_FILTERS,
  type SessionSidebarFilters,
} from "../../sessions/model/sessionFilters";
import type { Habit } from "../model/monoHabits";
import { HabitPage } from "./HabitPage";
import { NewHabitPage } from "./NewHabitPage";
import type { HabitActions } from "./MonoHabits";
import {
  LaunchedSessionPage,
  type ShownMonoSession,
} from "./MonoSessionList";
import type { StackPage } from "./PanelStack";

type Route = { kind: "new-habit" } | { kind: "habit"; id: string };

/**
 * The overview's stack, search and filters. A Mono starts at its own front
 * page, with all its sessions, whenever the panel moves to another one.
 */
export function useMonoOverviewNavigation({
  monoId,
  cwd,
  color,
  habits,
  actions,
  shownSession,
  onBackFromSession,
  onOpenSessionInWorkspace,
  shownDocumentId,
  onBackFromDocument,
  onOpenFile,
  onClose,
}: {
  monoId: string;
  /** Its conversation's folder, which habits run in. */
  cwd: string;
  color: string;
  habits: readonly Habit[] | undefined;
  actions: HabitActions;
  shownSession?: ShownMonoSession;
  onBackFromSession: () => void;
  onOpenSessionInWorkspace: (sessionId: string) => void | Promise<void>;
  shownDocumentId?: string;
  onBackFromDocument: () => void;
  onOpenFile?: (path: string) => void;
  onClose: () => void;
}) {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SessionSidebarFilters>(
    DEFAULT_SESSION_SIDEBAR_FILTERS,
  );
  // Another Mono starts at its own front page, with all its sessions.
  useEffect(() => {
    setRoutes([]);
    setQuery("");
    setFilters(DEFAULT_SESSION_SIDEBAR_FILTERS);
  }, [monoId]);
  const push = (route: Route) => setRoutes((current) => [...current, route]);
  const back = () => setRoutes((current) => current.slice(0, -1));

  const pages: StackPage[] = routes.flatMap((route, depth): StackPage[] => {
    if (route.kind === "new-habit")
      return [
        {
          key: "new-habit",
          node: <NewHabitPage monoId={monoId} onBack={back} onCreated={back} />,
        },
      ];
    // A habit removed while open closes its page.
    const habit = habits?.find((entry) => entry.id === route.id);
    if (!habit) return [];
    return [
      {
        key: `habit:${route.id}:${depth}`,
        node: (
          <HabitPage
            habit={habit}
            color={color}
            cwd={cwd}
            onBack={back}
            onRunNow={() => actions.runNow(habit.id)}
            onToggle={() => actions.toggle(habit.id)}
            onRemove={() => {
              actions.remove(habit.id);
              back();
            }}
          />
        ),
      },
    ];
  });

  // What the overview opened goes on top of everything, the way it would
  // from the list beneath.
  if (shownSession)
    pages.push({
      key: `session:${shownSession.sessionId}`,
      node: (
        <LaunchedSessionPage
          title={shownSession.title}
          onBack={onBackFromSession}
          onOpenInWorkspace={() =>
            onOpenSessionInWorkspace(shownSession.sessionId)
          }
          onClose={onClose}
        >
          {shownSession.pane}
        </LaunchedSessionPage>
      ),
    });
  if (shownDocumentId)
    pages.push({
      key: `document:${shownDocumentId}`,
      node: (
        <div className="flex min-h-0 flex-1 flex-col" data-mono-document-page>
          <ArtifactReader
            key={shownDocumentId}
            id={shownDocumentId}
            onBack={onBackFromDocument}
            onClose={onClose}
            onOpenFile={onOpenFile}
          />
        </div>
      ),
    });

  return { pages, query, setQuery, filters, setFilters, push };
}
