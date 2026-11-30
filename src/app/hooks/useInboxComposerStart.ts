import { useCallback, useEffect, type Dispatch, type SetStateAction } from "react";
import {
  ADD_NOTE_TO_CHAT_EVENT,
  type NoteComposerCard,
} from "../../features/notes/data/notes";
import { looksLikeProject } from "../../features/projects/model/recents";
import { linkedWorkItemFromInboxItem } from "../../features/sessions/data/sessionWorkItem";
import {
  inboxComposerCard,
  type InboxItem,
} from "../../features/inbox/model/githubTasks";
import { inboxTrackerDescription } from "../../features/inbox/model/inboxContext";
import {
  newDefaultSession,
  type Session,
} from "../../features/sessions/model/session";
import { newTab } from "../../features/workspace/model/layout";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { WorkspaceTab } from "../../features/workspace/model/layout";

type Options = {
  activeCwd?: string;
  sessionDefaults?: Session | SessionSummary;
  projectCwd: string;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setSidebarTab: (tab: "sessions", cwd: string) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setActiveTabId: (id: string) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  appendTab: (tab: WorkspaceTab, cwd?: string) => void;
};

/** Start a conversation from an inbox card or a note card. */
export function useInboxComposerStart({
  activeCwd,
  sessionDefaults,
  projectCwd,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  setSearchViewOpen,
  setSidebarTab,
  setSessions,
  setActiveTabId,
  setComposerFocused,
  appendTab,
}: Options) {
  const onStartInboxItem = useCallback(
    async (item: InboxItem, body?: string) => {
      const start = (description?: string) => {
        setInboxViewOpen(false);
        setNotesViewOpen(false);
        setAutomationsViewOpen(false);
        const cwd =
          item.projectPath || activeCwd || sessionDefaults?.cwd || projectCwd;
        setSidebarTab("sessions", cwd);
        const ref =
          item.provider === "linear" || item.provider === "jira"
            ? item.identifier?.trim() || `#${item.number}`
            : `#${item.number}`;
        const linkedWorkItem = linkedWorkItemFromInboxItem(item);
        const session = {
          ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
          title: `${ref} ${item.title}`,
          inboxCard: inboxComposerCard(item, description),
          ...(linkedWorkItem ? { linkedWorkItem } : {}),
        };
        const tab = newTab(session.id);
        setSessions((prev) => [...prev, session]);
        appendTab(tab, cwd);
        setActiveTabId(tab.id);
        setComposerFocused(true);
      };

      start(await inboxTrackerDescription(item, body));
    },
    [
      activeCwd,
      appendTab,
      projectCwd,
      sessionDefaults,
      setActiveTabId,
      setAutomationsViewOpen,
      setComposerFocused,
      setInboxViewOpen,
      setNotesViewOpen,
      setSessions,
      setSidebarTab,
    ],
  );

  const onAddNoteToChat = useCallback(
    (card: NoteComposerCard) => {
      if (!card.id) return;
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      const cwd =
        (card.sourceCwd && looksLikeProject(card.sourceCwd)
          ? card.sourceCwd
          : undefined) ||
        activeCwd ||
        sessionDefaults?.cwd ||
        projectCwd;
      setSidebarTab("sessions", cwd);
      const title = card.title.trim();
      const session = {
        ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
        ...(title ? { title } : {}),
        noteCard: card,
      };
      const tab = newTab(session.id);
      setSessions((prev) => [...prev, session]);
      appendTab(tab, cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
    },
    [
      activeCwd,
      appendTab,
      projectCwd,
      sessionDefaults,
      setActiveTabId,
      setAutomationsViewOpen,
      setComposerFocused,
      setInboxViewOpen,
      setNotesViewOpen,
      setSearchViewOpen,
      setSessions,
      setSidebarTab,
    ],
  );

  useEffect(() => {
    const onAdd = (event: Event) => {
      const card = (event as CustomEvent<NoteComposerCard>).detail;
      if (!card?.id) return;
      onAddNoteToChat(card);
    };
    window.addEventListener(ADD_NOTE_TO_CHAT_EVENT, onAdd);
    return () => window.removeEventListener(ADD_NOTE_TO_CHAT_EVENT, onAdd);
  }, [onAddNoteToChat]);

  return { onStartInboxItem, onAddNoteToChat };
}
