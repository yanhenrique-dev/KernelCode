import { createPortal } from "react-dom";
import { useLocale } from "../../../shared/lib/locale";
import { subscribeStorageFailures } from "../../../shared/lib/storage";
import { RotateCcw } from "../../../shared/ui/icons";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import {
  Modal,
  ModalBody,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
} from "../../../shared/ui/Modal";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { type RecentProject } from "../../projects/model/recents";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import {
  settingsSectionDescription,
  settingsSectionLabel,
  type CollapsedProjectRailMode,
  type SettingsSectionId,
} from "../model/settings";
import {
  removeWorktree,
  type RemoveWorktree,
} from "../../source-control/model/worktrees";
import type { Session } from "../../sessions/model/session";

/**
 * What shows while a page's code is still being read. The rows keep their
 * shape so the page does not jump when the content arrives.
 */
function SettingsPageFallback() {
  return (
    <div className="space-y-3 pt-2" aria-hidden data-settings-loading>
      {[0, 1, 2].map((row) => (
        <div key={row} className="h-16 rounded-xl bg-content/5" />
      ))}
    </div>
  );
}

const ConnectionsSettings = lazy(() =>
  import("../../connections/ui/ConnectionsSettings").then((m) => ({
    default: m.ConnectionsSettings,
  })),
);
const McpSettings = lazy(() =>
  import("./McpSettings").then((m) => ({ default: m.McpSettings })),
);
const SkillsPage = lazy(() =>
  import("../../skills/ui/SkillsPage").then((m) => ({ default: m.SkillsPage })),
);
const PermissionsPage = lazy(() =>
  import("./PermissionsPage").then((m) => ({ default: m.PermissionsPage })),
);
const GeneralPage = lazy(() =>
  import("./GeneralPage").then((m) => ({ default: m.GeneralPage })),
);
const OpenCodeSettings = lazy(() =>
  import("./OpenCodeSettings").then((m) => ({ default: m.OpenCodeSettings })),
);
const WorktreesPage = lazy(() =>
  import("../../source-control/ui/WorktreesPage").then((m) => ({
    default: m.WorktreesPage,
  })),
);
import { useAppearanceSettings } from "./appearanceSettings";
import {
  RevealedSetting,
  settingDomId,
  type SettingsAnchor,
} from "./settingsContext";
import { SettingsSearch } from "./SettingsSearch";
import { PageHeader } from "./PageHeader";
import { AppearancePage } from "./AppearancePage";
import { ChatPage } from "./ChatPage";
import { InboxPage } from "./InboxPage";
import { KeybindingsPage } from "./KeybindingsPage";
import { MonosPage } from "./MonosPage";
import { ProvidersPage } from "./ProvidersPage";
import { ArchivePage } from "./ArchivePage";

// Compatibility re-export only: `settingsContext` owns the type. New callers
// should import it from there instead of through this page module.
export type { SettingsAnchor } from "./settingsContext";

type Props = {
  section: SettingsSectionId;
  /** Card to scroll to; the General page is too long to land at the top. */
  anchor?: SettingsAnchor | null;
  /** Project to focus when opening notification settings from a quick action. */
  notificationProjectPath?: string | null;
  /** Changes for each quick action, including repeated requests for one project. */
  notificationSettingsRequest?: number;
  recents?: RecentProject[];
  cwd: string;
  sessions: SessionSummary[];
  notesSessionId?: string;
  notesCwd?: string;
  liveSessions?: Session[];
  onRemoveWorktree?: RemoveWorktree;
  onCheckWorktreeRemoval?: RemoveWorktree;
  onDeleteWorktreeSessions?: (
    sessionIds: readonly string[],
  ) => Promise<boolean>;
  /**
   * The inset layout's title bar slot. When given, the breadcrumb and actions
   * render there in place of the tabs and the page drops its own header row;
   * `null` means the slot hasn't mounted yet, so neither shows for a frame.
   */
  headerHost?: HTMLElement | null;
  onClose: () => void;
  /** Lets search jump to a setting that lives on another page. */
  onSelectSection?: (section: SettingsSectionId) => void;
  onOpenSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string, archived: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onRestoreProject?: (path: string) => void;
  onDeleteProject?: (path: string) => void;
  onOpenWhatsNew: (version: string) => void;
  collapsedProjectRailMode?: CollapsedProjectRailMode;
  onCollapsedProjectRailModeChange?: (mode: CollapsedProjectRailMode) => void;
};

export function SettingsView({
  section,
  anchor = null,
  notificationProjectPath = null,
  notificationSettingsRequest = 0,
  recents,
  cwd,
  sessions,
  notesSessionId,
  notesCwd,
  liveSessions,
  onRemoveWorktree = removeWorktree,
  onCheckWorktreeRemoval,
  onDeleteWorktreeSessions,
  headerHost,
  onClose,
  onSelectSection,
  onOpenSession,
  onArchiveSession,
  onDeleteSession,
  onRestoreProject,
  onDeleteProject,
  onOpenWhatsNew,
  collapsedProjectRailMode,
  onCollapsedProjectRailModeChange,
}: Props) {
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const scrollRef = useRef<HTMLDivElement>(null);
  const setScroll = useCallback(
    (element: HTMLDivElement | null) => {
      scrollRef.current = element;
      lockOverscroll(element);
    },
    [lockOverscroll],
  );
  const { t } = useLocale();
  const [revealed, setRevealed] = useState<string | null>(anchor);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => subscribeStorageFailures(() => setStorageFailed(true)), []);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const appearance = useAppearanceSettings(
    collapsedProjectRailMode,
    onCollapsedProjectRailModeChange,
  );

  useEffect(() => setRevealed(anchor), [anchor, notificationSettingsRequest]);

  // A section opens at its title, not where the previous one was scrolled.
  // Search still wins: the reveal effect below scrolls to the row next frame.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [section]);

  // Section is a dependency so a search result on another page scrolls once
  // that page has mounted the row.
  useEffect(() => {
    if (!revealed) return;
    // A collapsible group opens in its own effect; wait a frame so the row is
    // visible before scrolling to it.
    const frame = requestAnimationFrame(() => {
      // A project quick action lets the project card focus itself after discovery.
      if (!(revealed === "project-notifications" && notificationProjectPath)) {
        document
          .getElementById(settingDomId(revealed))
          ?.scrollIntoView?.({ block: "center" });
      }
    });
    const timer = window.setTimeout(() => setRevealed(null), 1800);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [revealed, section, notificationProjectPath, notificationSettingsRequest]);

  const onReveal = useCallback(
    (next: SettingsSectionId, settingId: string | null) => {
      if (next !== section) onSelectSection?.(next);
      setRevealed(settingId);
    },
    [onSelectSection, section],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape inside a field cancels the edit, not the whole settings view.
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          "input, textarea, select, [contenteditable='true']",
        )
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    // Let dialogs and other Settings controls handle Escape first.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The breadcrumb and page actions, in the page's own header row or the
  // inset title bar. There the bar already sits 6px past the rail, and the
  // card ends 6px short of the window, so the padding keeps both ends 10px
  // inside the card's edges.
  const inTitleBar = headerHost !== undefined;
  const settingsHeader = (
    <>
      <div
        className={`flex min-w-0 flex-1 items-center gap-2 text-[13px] ${
          inTitleBar ? "pr-3 pl-1" : "px-3"
        }`}
      >
        <span className="shrink-0 text-content/45">
          {t("shell.title.settings")}
        </span>
        <span aria-hidden className="shrink-0 text-content/25">
          /
        </span>
        <span className="min-w-0 truncate text-content">
          {settingsSectionLabel(section, t)}
        </span>
      </div>
      <div
        className={`flex shrink-0 items-center gap-1.5 ${
          inTitleBar ? "pr-4" : "pr-2"
        }`}
        data-tauri-drag-region="false"
      >
        {section === "appearance" ? (
          <button
            type="button"
            onClick={() => setConfirmRestore(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-content/50 hover:bg-content/10 hover:text-content"
          >
            <RotateCcw aria-hidden className="size-3.5" strokeWidth={1.75} />
            {t("settings.header.restore_defaults")}
          </button>
        ) : null}
        <SettingsSearch onReveal={onReveal} />
      </div>
    </>
  );

  return (
    <div
      role="region"
      aria-label={t("settings.header.breadcrumb")}
      data-app-settings
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {headerHost !== undefined ? (
        headerHost &&
        createPortal(
          <div className="flex h-full min-w-0 flex-1 items-center">
            {settingsHeader}
          </div>,
          headerHost,
        )
      ) : (
        <div
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {settingsHeader}
          <WindowControls />
        </div>
      )}

      {section === "skills" ? (
        <Suspense fallback={<SettingsPageFallback />}>
          <SkillsPage
            key={cwd}
            cwd={cwd}
            header={
              <PageHeader
                title={settingsSectionLabel(section, t)}
                description={settingsSectionDescription(section, t)}
              />
            }
          />
        </Suspense>
      ) : (
        <RevealedSetting value={revealed}>
          <div
            ref={setScroll}
            data-settings-scroll
            className="@container/settings min-h-0 flex-1 overflow-y-auto overscroll-none"
          >
            <div className="mx-auto w-full max-w-5xl px-5 py-6 pb-16 @min-[560px]/settings:px-8 @min-[560px]/settings:py-8">
              <PageHeader
                title={settingsSectionLabel(section, t)}
                description={settingsSectionDescription(section, t)}
              />
              <Suspense fallback={<SettingsPageFallback />}>
                {section === "general" ? (
                  <GeneralPage
                    onOpenWhatsNew={onOpenWhatsNew}
                    notesSessionId={notesSessionId}
                    notesCwd={notesCwd}
                  />
                ) : null}
                {section === "connections" ? <ConnectionsSettings /> : null}
                {section === "appearance" ? (
                  <AppearancePage appearance={appearance} />
                ) : null}
                {section === "chat" ? <ChatPage /> : null}
                {section === "keybindings" ? <KeybindingsPage /> : null}
                {section === "monos" ? <MonosPage /> : null}
                {section === "mcp" ? (
                  <McpSettings cwd={cwd} recents={recents} />
                ) : null}
                {section === "opencode" ? (
                  <Suspense fallback={<SettingsPageFallback />}>
                    <div className="space-y-8">
                      <OpenCodeSettings key={cwd} cwd={cwd} />
                    </div>
                  </Suspense>
                ) : null}
                {section === "permissions" ? (
                  <Suspense fallback={<SettingsPageFallback />}>
                    <PermissionsPage key={cwd} cwd={cwd} />
                  </Suspense>
                ) : null}
                {section === "providers" ? (
                  <ProvidersPage cwd={cwd} recents={recents} />
                ) : null}
                {section === "worktrees" ? (
                  <WorktreesPage
                    cwd={cwd}
                    recents={recents}
                    liveSessions={liveSessions}
                    onRemove={onRemoveWorktree}
                    onCheckRemove={onCheckWorktreeRemoval}
                    onDeleteSessions={onDeleteWorktreeSessions}
                  />
                ) : null}
                {section === "inbox" ? (
                  <InboxPage
                    cwd={cwd}
                    recents={recents}
                    notificationProjectPath={notificationProjectPath}
                    notificationSettingsRequest={notificationSettingsRequest}
                  />
                ) : null}
                {section === "archive" ? (
                  <ArchivePage
                    cwd={cwd}
                    sessions={sessions}
                    onOpenSession={onOpenSession}
                    onArchiveSession={onArchiveSession}
                    onDeleteSession={onDeleteSession}
                    onRestoreProject={onRestoreProject}
                    onDeleteProject={onDeleteProject}
                  />
                ) : null}
              </Suspense>
            </div>
          </div>
        </RevealedSetting>
      )}
      {storageFailed ? (
        <p
          role="alert"
          className="mx-4 mb-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
        >
          {t("settings.common.storage_failed")}
        </p>
      ) : null}
      {confirmRestore ? (
        <Modal
          title={t("settings.header.restore_defaults.title")}
          size="sm"
          onClose={() => setConfirmRestore(false)}
        >
          <ModalBody>
            <p className="text-[13px] leading-[1.55] text-content/70">
              {t("settings.header.restore_defaults.body")}
            </p>
          </ModalBody>
          <ModalFooter>
            <button
              type="button"
              onClick={() => setConfirmRestore(false)}
              className={modalButtonGhost}
            >
              {t("settings.common.cancel")}
            </button>
            <button
              type="button"
              onClick={() => {
                appearance.restoreDefaults();
                setConfirmRestore(false);
              }}
              className={modalButtonDanger}
            >
              {t("settings.header.restore_defaults")}
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </div>
  );
}
