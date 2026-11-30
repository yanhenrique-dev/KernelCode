import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { invokeCommand } from "../../platform/tauri/commands";
import { inboxAskKey } from "../../features/inbox/model/inboxAsk";
import { inboxTrackerDescription } from "../../features/inbox/model/inboxContext";
import { peekGitlabWorkItemDetails, gitlabWorkItemDetails } from "../../features/inbox/model/gitlab";
import { peekAzureDevOpsWorkItemDetails, azureDevOpsWorkItemDetails } from "../../features/inbox/model/azureDevOps";
import {
  newDefaultSession,
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import type { InboxItem } from "../../features/inbox/model/githubTasks";
import { deleteSession } from "../../features/sessions/data/sessionStore";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import { forgetHarnessSession } from "../../integrations/harness";
import { trNow } from "../model/localeNow";

import type { InboxSessionPortal } from "../../features/inbox/ui/InboxDiscussionPanel";

type Portal = InboxSessionPortal | null;

type Options = {
  sessionsRef: MutableRefObject<Session[]>;
  openingInboxSessions: MutableRefObject<Map<string, Promise<string>>>;
  removingSessionIds: MutableRefObject<Set<string>>;
  sidebarCwd: string;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setInboxAskPortal: Dispatch<SetStateAction<Portal>>;
  stopSessionForRemoval: (id: string) => Promise<Session | undefined>;
};

/** Create and restart the temporary sessions behind inbox "ask" cards. */
export function useInboxAskSession({
  sessionsRef,
  openingInboxSessions,
  removingSessionIds,
  sidebarCwd,
  setSessions,
  setInboxAskPortal,
  stopSessionForRemoval,
}: Options) {
  const onAskInboxItem = useCallback(
    (item: InboxItem): Promise<string> => {
      const key = inboxAskKey(item);
      const pending = openingInboxSessions.current.get(key);
      if (pending) return pending;
      const opening = (async () => {
        let session = sessionsRef.current.find(
          (entry) => entry.inboxAsk?.key === key,
        );
        if (!session) {
          const candidate = item.projectPath || sidebarCwd;
          const cwd =
            candidate && candidate !== "~"
              ? candidate
              : await invokeCommand("default_cwd");
          const description =
            item.provider === "linear" || item.provider === "jira"
              ? await inboxTrackerDescription(item)
              : item.provider === "gitlab" &&
                  (item.kind === "issue" || item.kind === "pr")
                ? (
                    peekGitlabWorkItemDetails(
                      item.repo,
                      item.kind,
                      item.number,
                    ) ??
                    (await gitlabWorkItemDetails(
                      item.repo,
                      item.kind,
                      item.number,
                    ))
                  ).body
                : item.provider === "azuredevops" &&
                    (item.kind === "issue" || item.kind === "pr")
                  ? (
                      peekAzureDevOpsWorkItemDetails(
                        item.repo,
                        item.kind,
                        item.number,
                      ) ??
                      (await azureDevOpsWorkItemDetails(
                        item.repo,
                        item.kind,
                        item.number,
                      ))
                    ).body
                  : undefined;
          session = {
            ...newDefaultSession(cwd),
            title: trNow("inapp.title.ask", { title: item.title }),
            inboxAsk: {
              key,
              title: item.title,
              url: item.url,
              provider: item.provider,
              description,
            },
          };
          sessionsRef.current = [...sessionsRef.current, session];
          setSessions(sessionsRef.current);
        }
        return session.id;
      })();
      openingInboxSessions.current.set(key, opening);
      void opening.then(
        () => openingInboxSessions.current.delete(key),
        () => openingInboxSessions.current.delete(key),
      );
      return opening;
    },
    [openingInboxSessions, sessionsRef, setSessions, sidebarCwd],
  );

  const onRestartInboxAsk = useCallback(
    async (item: InboxItem): Promise<string> => {
      const id = await onAskInboxItem(item);
      const current = sessionsRef.current.find((session) => session.id === id);
      if (!current) throw new Error(trNow("session.unavailable.generic"));
      removingSessionIds.current.add(id);
      try {
        await stopSessionForRemoval(id);
        const stopped =
          sessionsRef.current.find((session) => session.id === id) ?? current;
        await Promise.all(
          sessionChildHarnesses(stopped).map((harness) =>
            forgetHarnessSession(harness, id),
          ),
        );
        const imagePaths = stopped.blocks.flatMap((block) =>
          block.role === "image" && block.image ? [block.image.path] : [],
        );
        await deleteSession(id, imagePaths);
        const fresh = {
          ...newSession(
            stopped.harness,
            stopped.cwd,
            stopped.model,
            stopped.runtimeMode,
            stopped.modelSettings,
          ),
          title: stopped.title,
          inboxAsk: stopped.inboxAsk,
        };
        const next = sessionsRef.current.map((session) =>
          session.id === id ? fresh : session,
        );
        sessionsRef.current = next;
        setSessions(next);
        setInboxAskPortal((portal) =>
          portal?.sessionId === id
            ? { ...portal, sessionId: fresh.id }
            : portal,
        );
        return fresh.id;
      } finally {
        removingSessionIds.current.delete(id);
      }
    },
    [onAskInboxItem, removingSessionIds, sessionsRef, setInboxAskPortal, setSessions, stopSessionForRemoval],
  );

  return { onAskInboxItem, onRestartInboxAsk };
}
