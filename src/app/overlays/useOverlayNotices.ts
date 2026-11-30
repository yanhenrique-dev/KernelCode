import {
  useCallback,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import { hiddenApprovalNotices } from "../../features/notifications/model/approvalToast";
import type { Session } from "../../features/sessions/model/session";
import type { InstalledUpdate } from "../../shared/lib/updateNotice";
import { releaseNotesForVersion } from "../../features/workspace/model/releaseNotes";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { message } from "../../platform/tauri/dialogs";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  promptableSessions: readonly Session[];
  activeTabId: string;
  tabs: readonly WorkspaceTab[];
  composerFocused: boolean;
  monoViewId: string | null;
  monoCovers: boolean;
  setUpdateNotice: Dispatch<SetStateAction<InstalledUpdate | null>>;
  setWhatsNewVersion: Dispatch<SetStateAction<string | null>>;
  t: Translate;
};

/**
 * Notice state owned by the App: approval toasts, notification stack offsets,
 * the installed-update prompt and the What's-new dialog.
 */
export function useOverlayNotices({
  promptableSessions,
  activeTabId,
  tabs,
  composerFocused,
  monoViewId,
  monoCovers,
  setUpdateNotice,
  setWhatsNewVersion,
  t,
}: Options) {
  const hiddenApprovalToasts = useMemo(
    () =>
      hiddenApprovalNotices(
        monoViewId
          ? promptableSessions.filter((session) => session.id !== monoViewId)
          : promptableSessions,
        monoCovers ? "" : activeTabId,
        tabs,
        composerFocused,
      ),
    [
      promptableSessions,
      activeTabId,
      tabs,
      composerFocused,
      monoViewId,
      monoCovers,
    ],
  );
  const [reminderNoticesHeight, setReminderNoticesHeight] = useState(0);
  const [harnessUpdateHeight, setHarnessUpdateHeight] = useState(0);
  // The footer's slot for the resource pressure chip. Monitoring continues
  // while the footer is hidden.
  const [pressureChipHost, setPressureChipHost] =
    useState<HTMLSpanElement | null>(null);

  const onOpenWhatsNew = useCallback(
    (version: string) => {
      const document = releaseNotesForVersion(version);
      if (!document) {
        void message(t("surface.release.unavailable"), {
          title: "KernelCode",
        });
        return;
      }
      setWhatsNewVersion(document.source.version);
    },
    [setWhatsNewVersion, t],
  );

  const onDismissUpdate = useCallback(() => {
    setUpdateNotice(null);
  }, [setUpdateNotice]);

  return {
    hiddenApprovalToasts,
    reminderNoticesHeight,
    setReminderNoticesHeight,
    harnessUpdateHeight,
    setHarnessUpdateHeight,
    pressureChipHost,
    setPressureChipHost,
    onOpenWhatsNew,
    onDismissUpdate,
  };
}

type LiveAgentOptions = {
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  onOpenApprovalSession: (sessionId: string) => void;
};

/** Opens the session behind an approval/notification row. */
export function useLiveAgentSelection({
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  onOpenApprovalSession,
}: LiveAgentOptions) {
  return useCallback(
    (sessionId: string) => {
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      onOpenApprovalSession(sessionId);
    },
    [
      onOpenApprovalSession,
      setAutomationsViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setSearchViewOpen,
    ],
  );
}
