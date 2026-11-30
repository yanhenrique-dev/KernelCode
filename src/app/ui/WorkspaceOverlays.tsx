import { type ComponentProps, type RefObject } from "react";

import { AddRemoteProjectDialog } from "../../features/connections/ui/AddRemoteProjectDialog";
import { FilePicker } from "../../features/files/ui/FilePicker";
import { ResourcePressureNotice } from "../../features/notifications/ui/ResourcePressureNotice";
import { HarnessUpdateNotice } from "../../features/providers/ui/HarnessUpdateNotice";
import { ApprovalToasts } from "../../features/sessions/ui/ApprovalToasts";
import {
  DeleteSessionDialog,
  type SessionDeleteChoice,
} from "../../features/sessions/ui/DeleteSessionDialog";
import { ReminderNotices } from "../../features/sessions/ui/ReminderNotices";
import type { Session } from "../../features/sessions/model/session";
import type { SessionDeleteDialog as SessionDeleteDialogState } from "../hooks/useSessionDeleteDialog";
import { UpdateDialogHost } from "../shell/UpdateDialog";
import { WhatsNewDialog } from "../shell/WhatsNewDialog";
import { CloseWindowDialog } from "./CloseWindowDialog";

type FilePickerProps = ComponentProps<typeof FilePicker>;
type ApprovalProps = ComponentProps<typeof ApprovalToasts>;
type ReminderProps = ComponentProps<typeof ReminderNotices>;

type Props = {
  filePickerOpen: boolean;
  filePickerResetToken: number;
  filesCwd: FilePickerProps["cwd"];
  openFilePaths: FilePickerProps["openPaths"];
  filePickerInitialQuery: FilePickerProps["initialQuery"];
  onOpenFile: FilePickerProps["onOpenFile"];
  onReload: () => void;
  onCloseFilePicker: () => void;

  sessionDelete: SessionDeleteDialogState | null | undefined;
  onCloseSessionDelete: () => void;
  onConfirmSessionDelete: (choice: SessionDeleteChoice) => unknown;

  reminderNoticesHeight: number;
  harnessUpdateHeight: number;
  onHarnessUpdateHeight: (height: number) => void;

  sessionsRef: RefObject<Session[]>;
  onStopAgent: (id: string) => void | Promise<unknown>;
  onStopSession: (id: string) => void | Promise<unknown>;
  onPressureChange?: (active: boolean) => void;
  pressureChipHost: HTMLElement | null;
  insetLayout: boolean;

  approvalNotices: ApprovalProps["notices"];
  onFocusApprovalSession: ApprovalProps["onFocusSession"];
  onApproval: ApprovalProps["onApproval"];

  reminderNotices: Omit<ReminderProps, "onHeightChange">;
  onReminderNoticesHeight: (height: number) => void;

  whatsNewVersion: string | null;
  onCloseWhatsNew: () => void;

  remoteProjectDialogOpen: boolean;
  onCancelRemoteProject: () => void;
  onOpenRemoteProject: (key: string) => void;
};

/**
 * Dialogs and notices layered over the workspace. Notification offsets stack
 * in one place so a new banner only needs to register its height.
 */
export function WorkspaceOverlays({
  filePickerOpen,
  filePickerResetToken,
  filesCwd,
  openFilePaths,
  filePickerInitialQuery,
  onOpenFile,
  onReload,
  onCloseFilePicker,
  sessionDelete,
  onCloseSessionDelete,
  onConfirmSessionDelete,
  reminderNoticesHeight,
  harnessUpdateHeight,
  onHarnessUpdateHeight,
  sessionsRef,
  onStopAgent,
  onStopSession,
  onPressureChange,
  pressureChipHost,
  insetLayout,
  approvalNotices,
  onFocusApprovalSession,
  onApproval,
  reminderNotices,
  onReminderNoticesHeight,
  whatsNewVersion,
  onCloseWhatsNew,
  remoteProjectDialogOpen,
  onCancelRemoteProject,
  onOpenRemoteProject,
}: Props) {
  const remindersOffset = reminderNoticesHeight
    ? reminderNoticesHeight + 8
    : 0;

  return (
    <>
      {filePickerOpen ? (
        <FilePicker
          key={filePickerResetToken}
          open
          cwd={filesCwd}
          openPaths={openFilePaths}
          initialQuery={filePickerInitialQuery}
          onOpenFile={onOpenFile}
          onRunAction={(id) => {
            if (id === "reload") onReload();
          }}
          onClose={onCloseFilePicker}
        />
      ) : null}

      {sessionDelete && (
        <DeleteSessionDialog
          title={sessionDelete.title}
          hasProvider={Boolean(sessionDelete.providerSessionId)}
          providerCanDelete={sessionDelete.providerCanDelete}
          {...(sessionDelete.unusedWorktree
            ? { unusedWorktree: sessionDelete.unusedWorktree }
            : {})}
          busy={sessionDelete.busy}
          error={sessionDelete.error}
          onClose={onCloseSessionDelete}
          onConfirm={(choice) => void onConfirmSessionDelete(choice)}
        />
      )}
      <HarnessUpdateNotice
        topOffset={12 + remindersOffset}
        onHeightChange={onHarnessUpdateHeight}
      />
      <ResourcePressureNotice
        sessions={sessionsRef}
        onStopAgent={onStopAgent}
        onStopSession={onStopSession}
        onPressureChange={onPressureChange}
        chipHost={pressureChipHost}
        insetChip={insetLayout}
      />
      <ApprovalToasts
        notices={approvalNotices}
        topOffset={
          12 +
          remindersOffset +
          (harnessUpdateHeight ? harnessUpdateHeight + 8 : 0)
        }
        onFocusSession={onFocusApprovalSession}
        onApproval={onApproval}
      />
      <ReminderNotices
        {...reminderNotices}
        onHeightChange={onReminderNoticesHeight}
      />
      <CloseWindowDialog />
      <UpdateDialogHost />
      {whatsNewVersion ? (
        <WhatsNewDialog
          version={whatsNewVersion}
          onClose={onCloseWhatsNew}
        />
      ) : null}
      {remoteProjectDialogOpen ? (
        <AddRemoteProjectDialog
          onCancel={onCancelRemoteProject}
          onOpen={onOpenRemoteProject}
        />
      ) : null}
    </>
  );
}
