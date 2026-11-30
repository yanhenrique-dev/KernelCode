import {
  useCallback,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";
import type { AppSessionPlacement } from "../../features/agent-app/model/agentApp";
import type { RecentProject } from "../../features/projects/model/recents";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import { acceptSessionLaunch } from "../model/sessionLaunch";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import { submitWithSettlement } from "../model/managedSubmission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import type { Submit } from "../model/submission";
import type { Attachment, Session } from "../../features/sessions/model/session";
import {
  leafIds,
  splitPane,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import { sameProjectPath } from "../../features/projects/model/recents";
import { useLocale } from "../../shared/lib/locale";

export type SessionLaunchDeps = {
  session: {
    ref: RefObject<Session[]>;
    setSessions: Dispatch<SetStateAction<Session[]>>;
  };
  tabs: {
    ref: RefObject<WorkspaceTab[]>;
    setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
    append: (tab: WorkspaceTab, cwd?: string) => void;
  };
  project: {
    setCwd: Dispatch<SetStateAction<string>>;
    setRecents: Dispatch<SetStateAction<RecentProject[]>>;
  };
  view: {
    setActiveTabId: (id: string) => void;
    setComposerFocused: Dispatch<SetStateAction<boolean>>;
    setSidebarTab: (tab: SidebarTabId, project?: string) => void;
    closeSearch: () => void;
    closeInbox: () => void;
    closeNotes: () => void;
    closeAutomations: () => void;
  };
  submit: {
    submit: Submit;
    saveDraft: (
      sessionId: string,
      text: string,
      attachments?: Attachment[],
      appRequestId?: string,
    ) => SubmissionAcceptance;
  };
};

/**
 * Accepts a session launched by an agent or an automation: seeds the session,
 * places its tab, reveals the project and submits the opening prompt. The
 * workspace state it writes stays behind small ports so the launch flow reads
 * as one operation.
 */
export function useSessionLaunch(deps: SessionLaunchDeps) {
  const { t } = useLocale();
  // The port object is rebuilt every render; the launch callback reads the
  // newest one so its identity stays stable for the receipt queue.
  const current = useRef(deps);
  current.current = deps;
  const translate = useRef(t);
  translate.current = t;

  const launchSession = useCallback(
    (
      launch: SessionLaunch,
      deliveryId: string,
      placement?: AppSessionPlacement,
      onSettled?: (outcome: ControlOutcome) => void,
      openTab?: boolean,
    ) => {
      const { session, tabs, project, view, submit } = current.current;
      return acceptSessionLaunch(
        launch,
        deliveryId,
        {
          getSessions: () => session.ref.current,
          updateSessions: (update) => {
            session.ref.current = update(session.ref.current);
            // Compose with submission's queued transcript updates.
            session.setSessions(update);
          },
          appendTab: tabs.append,
          placeSession: (sessionId, target, cwd) => {
            const anchor = session.ref.current.find(
              (entry) => entry.id === target.besideSessionId,
            );
            const tab = tabs.ref.current.find((entry) =>
              leafIds(entry.layout).includes(target.besideSessionId),
            );
            if (!anchor || !sameProjectPath(anchor.cwd, cwd) || !tab)
              throw new Error(translate.current("app.gate.proposal.validate_targets"));
            const nextTabs = tabs.ref.current.map((entry) =>
              entry.id === tab.id
                ? {
                    ...entry,
                    layout: splitPane(
                      entry.layout,
                      target.besideSessionId,
                      target.direction,
                      sessionId,
                    ),
                    focusedId: launch.reveal ? sessionId : entry.focusedId,
                    diffFocused: launch.reveal ? false : entry.diffFocused,
                  }
                : entry,
            );
            tabs.ref.current = nextTabs;
            tabs.setTabs(nextTabs);
            return tab.id;
          },
          setProjectCwd: project.setCwd,
          setRecents: project.setRecents,
          revealTab: (id, cwd) => {
            view.setActiveTabId(id);
            view.setComposerFocused(false);
            view.closeSearch();
            view.closeInbox();
            view.closeNotes();
            view.closeAutomations();
            view.setSidebarTab("sessions", cwd);
          },
          submit: (id, text, attachments, options) =>
            onSettled
              ? submitWithSettlement({
                  submit: (settle) =>
                    submit.submit(id, text, attachments, {
                      ...options,
                      appRequestId: deliveryId,
                      onSettled: settle,
                    }),
                  onSettled,
                  rejectionMessage: translate.current("app.gate.monitored.start_failed"),
                })
              : submit.submit(id, text, attachments, options),
          saveDraft: (id, prompt, attachments, requestId) =>
            flushSync(() =>
              submit.saveDraft(id, prompt, attachments, requestId),
            ),
        },
        placement,
        openTab,
      );
    },
    [],
  );

  return { launchSession };
}
