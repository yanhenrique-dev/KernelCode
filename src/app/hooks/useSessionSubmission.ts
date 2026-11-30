import { useCallback, useRef } from "react";
import type { SubmitOptions } from "../model/submission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import type { Attachment } from "../../features/sessions/model/session";
import { prepareSubmission } from "./submission/admission";
import { startSubmissionTurn } from "./submission/runner";
import type { SessionSubmitDeps } from "./submission/types";

export type { SessionSubmitDeps };
export { agentNotesPrompt } from "./submission/runner";

/**
 * Submits a turn to a session's provider.
 *
 * This hook is the adapter between the app's state ports and the submission
 * modules: admission decides whether and where the turn belongs, then the
 * runner prepares the checkout, sends the prompt and settles the transcript.
 */
export function useSessionSubmit(deps: SessionSubmitDeps) {
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const submitSession = useCallback(
    (
      sessionId: string,
      text: string,
      attachments: Attachment[] = [],
      options?: SubmitOptions,
    ): SubmissionAcceptance => {
      const { state, refs, flows, editing, workspace, helpers } =
        depsRef.current;

      const decision = prepareSubmission({
        sessionId,
        text,
        attachments,
        options,
        ports: {
          sessionsRef: state.sessionsRef,
          setSessions: state.setSessions,
          removingSessionIds: refs.removingSessionIds.current,
          removingWorktreePaths: refs.removingWorktreePaths.current,
          switchingWorktrees: refs.switchingWorktrees.current,
          isSwitchingNavigation: (id) =>
            workspace.workspaceNavigation.isSwitching(id),
          editedResends: editing.editedResends,
          enqueueHarnessEvent: flows.enqueueHarnessEvent,
          flushHarnessEvents: flows.flushHarnessEvents,
          turnGen: refs.turnGen,
          dismissNoticesForContinuedSession:
            flows.dismissNoticesForContinuedSession,
          projectLocationSyncs: refs.projectLocationSyncs,
          applyProjectLocationChange: flows.applyProjectLocationChange,
          submitAfterProjectSync: () => flows.submitAfterProjectSyncRef.current,
        },
      });
      if (decision.kind === "acceptance") return decision.acceptance;

      startSubmissionTurn({
        sessionId,
        text,
        attachments,
        options,
        candidate: decision.candidate,
        plan: decision.plan,
        monoRotation: decision.monoRotation,
        ports: {
          sessionsRef: state.sessionsRef,
          setSessions: state.setSessions,
          activeSessionIdRef: refs.activeSessionIdRef,
          switchingWorktrees: refs.switchingWorktrees,
          turnGen: refs.turnGen,
          stopSettlingRef: refs.stopSettlingRef,
          workspacePins: workspace.workspacePins,
          enqueueHarnessEvent: flows.enqueueHarnessEvent,
          flushHarnessEvents: flows.flushHarnessEvents,
          dismissNoticesForContinuedSession:
            flows.dismissNoticesForContinuedSession,
          editedResends: editing.editedResends,
          helpers,
        },
      });
      return true;
    },
    [],
  );

  return { submitSession };
}
