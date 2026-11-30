import { useCallback, useEffect, useRef, useState } from "react";
import { saveOpenMono } from "../../features/monos/model/mono";
import type { MonoActivitySelection } from "../../features/monos/model/monoActivity";
import type { MonoOverviewTab } from "../../features/monos/ui/MonoOverview";
import type { MonoChangesRequest } from "../../features/monos/ui/MonoChangesView";
import type { Block } from "../../features/sessions/model/session";

/**
 * View state for a Mono: the Mono shown full width, its overview panel and the
 * page the overview is on.
 *
 * The overview only counts as open while a Mono view exists, and the session it
 * shows is only "shown" while the overview is open. Hidden overviews forget the
 * session and document they were showing, so reopening starts on the list.
 */
export function useMonoWorkspaceView() {
  const [monoViewId, setMonoViewId] = useState<string | null>(null);
  // A Mono opens with its overview beside the chat until it is hidden.
  const [monoOverviewOpen, setMonoOverviewOpen] = useState(true);
  const [monoOverviewTab, setMonoOverviewTab] =
    useState<MonoOverviewTab>("sessions");
  const monoOverviewOpenRef = useRef(monoOverviewOpen);
  monoOverviewOpenRef.current = monoOverviewOpen;
  const monoOverviewTabRef = useRef(monoOverviewTab);
  monoOverviewTabRef.current = monoOverviewTab;
  // The Mono whose settings dialog is open; another Mono's view closes it.
  const [monoSettingsFor, setMonoSettingsFor] = useState<string | null>(null);
  // What the overview's Changes tab was last asked to show.
  const [monoChangesRequest, setMonoChangesRequest] =
    useState<MonoChangesRequest>({});
  const [monoActivity, setMonoActivity] =
    useState<MonoActivitySelection | null>(null);
  // A launched session or a document open over the overview's list. Hiding
  // the overview leaves them, so it opens on its list again.
  const [monoShownSession, setMonoShownSession] = useState<string | null>(null);
  const [monoOverviewDocument, setMonoOverviewDocument] = useState<
    string | null
  >(null);
  useEffect(() => {
    if (monoOverviewOpen) return;
    setMonoShownSession(null);
    setMonoOverviewDocument(null);
  }, [monoOverviewOpen]);
  // Whether the shown session, rather than the Mono's chat, holds focus.
  const [monoShownSessionFocused, setMonoShownSessionFocused] = useState(false);
  const shownMonoSessionId =
    monoViewId && monoOverviewOpen && monoShownSession
      ? monoShownSession
      : undefined;
  const shownMonoSessionIdRef = useRef(shownMonoSessionId);
  shownMonoSessionIdRef.current = shownMonoSessionId;

  // A document opened from the chat shows on the overview's Documents tab,
  // the same page the tab opens it on.
  const onOpenMonoArtifact = useCallback((_sessionId: string, id: string) => {
    setMonoShownSession(null);
    setMonoOverviewDocument(id);
    setMonoOverviewTab("documents");
    setMonoOverviewOpen(true);
  }, []);

  // A turn's activity shows on the overview's Activity tab; picking the shown
  // one again clears it.
  const onShowMonoActivity = useCallback(
    (sessionId: string, turnId: string, blocks: Block[]) => {
      const shown =
        monoOverviewOpenRef.current &&
        monoOverviewTabRef.current === "activity";
      setMonoShownSession(null);
      setMonoOverviewDocument(null);
      setMonoOverviewTab("activity");
      setMonoOverviewOpen(true);
      setMonoActivity((previous) =>
        shown && previous?.sessionId === sessionId && previous.turnId === turnId
          ? null
          : { sessionId, turnId, blocks },
      );
    },
    [],
  );

  const monoViewIdRef = useRef(monoViewId);
  monoViewIdRef.current = monoViewId;
  const monoViewRequest = useRef(0);
  const closeMonoView = useCallback(() => {
    monoViewRequest.current += 1;
    monoViewIdRef.current = null;
    saveOpenMono(undefined);
    setMonoViewId(null);
    setMonoActivity(null);
  }, []);

  return {
    monoViewId,
    monoOverviewOpen,
    monoOverviewTab,
    monoSettingsFor,
    monoShownSession,
    monoOverviewDocument,
    monoActivity,
    monoShownSessionFocused,
    monoChangesRequest,
    shownMonoSessionId,
    setMonoViewId,
    setMonoOverviewOpen,
    setMonoOverviewTab,
    setMonoSettingsFor,
    setMonoShownSession,
    setMonoOverviewDocument,
    setMonoActivity,
    setMonoShownSessionFocused,
    setMonoChangesRequest,
    monoViewIdRef,
    monoOverviewOpenRef,
    monoOverviewTabRef,
    shownMonoSessionIdRef,
    monoViewRequest,
    onOpenMonoArtifact,
    onShowMonoActivity,
    closeMonoView,
  };
}
