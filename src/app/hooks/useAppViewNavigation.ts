import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import { OPEN_CONNECTIONS_EVENT } from "../../features/connections/model/connections";
import type { ConnectableInboxSource } from "../../features/inbox/model/inboxFilters";
import {
  loadNotesEnabled,
  saveSettingsSection,
  type SettingsSectionId,
} from "../../features/settings/model/settings";
import type { SettingsAnchor } from "../../features/settings/ui/SettingsView";
import type { AppView } from "../../features/workspace/model/appViewTabs";

export type AppViewNavigationState = {
  searchViewOpen: boolean;
  inboxViewOpen: boolean;
  notesViewOpen: boolean;
  automationsViewOpen: boolean;
  settingsOpen: boolean;
  searchViewFocusToken: number;
  openAppViews: AppView[];
};

export type AppViewNavigationSetters = {
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setSearchViewFocusToken: Dispatch<SetStateAction<number>>;
  setOpenAppViews: Dispatch<SetStateAction<AppView[]>>;
  setSettingsSection: Dispatch<SetStateAction<SettingsSectionId>>;
  setSettingsAnchor: Dispatch<SetStateAction<SettingsAnchor | null>>;
  setNotificationProjectPath: Dispatch<SetStateAction<string | null>>;
  setNotificationSettingsRequest: Dispatch<SetStateAction<number>>;
};

export type AppViewNavigationDeps = {
  state: AppViewNavigationState;
  setters: AppViewNavigationSetters;
  workspaceNavigation: { cancel: () => void };
  closeMonoView: () => void;
  closeFilePicker: () => void;
};

/**
 * Opens and closes the app-level surfaces (Search, Inbox, Notes, Automations
 * and Settings) and remembers which ones were open before Settings.
 *
 * The workspace still owns the booleans and their refs because they are read
 * by effects that run before `useWorkspaceNavigation` can be called. This hook
 * owns every transition between them, so no handler has to repeat the full
 * close/open sequence.
 */
export function useAppViewNavigation({
  state,
  setters,
  workspaceNavigation,
  closeMonoView,
  closeFilePicker,
}: AppViewNavigationDeps) {
  const stateRef = useRef(state);
  stateRef.current = state;
  const settersRef = useRef(setters);
  settersRef.current = setters;
  // `workspaceNavigation` is rebuilt on every render by its hook. Keeping the
  // latest value in a ref lets these callbacks stay stable, so the window
  // listeners below register once instead of on every render.
  const actionsRef = useRef({
    workspaceNavigation,
    closeMonoView,
    closeFilePicker,
  });
  actionsRef.current = {
    workspaceNavigation,
    closeMonoView,
    closeFilePicker,
  };
  const settingsReturnViewRef = useRef({
    search: false,
    inbox: false,
    notes: false,
    automations: false,
  });

  const rememberAppView = useCallback((view: AppView) => {
    settersRef.current.setOpenAppViews((current) =>
      current.includes(view) ? current : [...current, view],
    );
  }, []);

  const closeDataViews = useCallback(() => {
    startTransition(() => {
      const set = settersRef.current;
      set.setSearchViewOpen(false);
      set.setInboxViewOpen(false);
      set.setNotesViewOpen(false);
      set.setAutomationsViewOpen(false);
    });
  }, []);

  const closeAllViews = useCallback(() => {
    startTransition(() => {
      const set = settersRef.current;
      set.setSearchViewOpen(false);
      set.setInboxViewOpen(false);
      set.setNotesViewOpen(false);
      set.setAutomationsViewOpen(false);
      set.setSettingsOpen(false);
    });
  }, []);

  const removeAppView = useCallback((view: AppView) => {
    const set = settersRef.current;
    set.setOpenAppViews((current) => current.filter((entry) => entry !== view));
    if (view === "search") set.setSearchViewOpen(false);
    if (view === "inbox") set.setInboxViewOpen(false);
    if (view === "notes") set.setNotesViewOpen(false);
    if (view === "automations") set.setAutomationsViewOpen(false);
  }, []);

  const onOpenSearch = useCallback(() => {
    const actions = actionsRef.current;
    actions.workspaceNavigation.cancel();
    startTransition(() => {
      actions.closeMonoView();
      rememberAppView("search");
      actions.closeFilePicker();
      const set = settersRef.current;
      set.setSettingsOpen(false);
      set.setInboxViewOpen(false);
      set.setNotesViewOpen(false);
      set.setAutomationsViewOpen(false);
      set.setSearchViewOpen(true);
      set.setSearchViewFocusToken((token) => token + 1);
    });
  }, [rememberAppView]);

  const onLeaveSearch = useCallback(() => {
    settersRef.current.setSearchViewOpen(false);
  }, []);

  const onOpenInbox = useCallback(() => {
    const actions = actionsRef.current;
    actions.workspaceNavigation.cancel();
    startTransition(() => {
      actions.closeMonoView();
      rememberAppView("inbox");
      actions.closeFilePicker();
      const set = settersRef.current;
      set.setSettingsOpen(false);
      set.setSearchViewOpen(false);
      set.setNotesViewOpen(false);
      set.setAutomationsViewOpen(false);
      set.setInboxViewOpen(true);
    });
  }, [rememberAppView]);

  const onLeaveInbox = useCallback(() => {
    settersRef.current.setInboxViewOpen(false);
  }, []);

  const onOpenNotes = useCallback(() => {
    const actions = actionsRef.current;
    actions.workspaceNavigation.cancel();
    if (!loadNotesEnabled()) return;
    startTransition(() => {
      actions.closeMonoView();
      rememberAppView("notes");
      actions.closeFilePicker();
      const set = settersRef.current;
      set.setSettingsOpen(false);
      set.setSearchViewOpen(false);
      set.setInboxViewOpen(false);
      set.setAutomationsViewOpen(false);
      set.setNotesViewOpen(true);
    });
  }, [rememberAppView]);

  const onLeaveNotes = useCallback(() => {
    settersRef.current.setNotesViewOpen(false);
  }, []);

  const onOpenAutomations = useCallback(() => {
    const actions = actionsRef.current;
    actions.workspaceNavigation.cancel();
    startTransition(() => {
      actions.closeMonoView();
      rememberAppView("automations");
      actions.closeFilePicker();
      const set = settersRef.current;
      set.setSettingsOpen(false);
      set.setSearchViewOpen(false);
      set.setInboxViewOpen(false);
      set.setNotesViewOpen(false);
      set.setAutomationsViewOpen(true);
    });
  }, [rememberAppView]);

  const onLeaveAutomations = useCallback(() => {
    settersRef.current.setAutomationsViewOpen(false);
  }, []);

  const openSettings = useCallback(
    (section?: SettingsSectionId, anchor?: SettingsAnchor) => {
      actionsRef.current.workspaceNavigation.cancel();
      const current = stateRef.current;
      if (!current.settingsOpen) {
        settingsReturnViewRef.current = {
          search: current.searchViewOpen,
          inbox: current.inboxViewOpen,
          notes: current.notesViewOpen,
          automations: current.automationsViewOpen,
        };
      }
      startTransition(() => {
        const set = settersRef.current;
        set.setSearchViewOpen(false);
        set.setInboxViewOpen(false);
        set.setNotesViewOpen(false);
        set.setAutomationsViewOpen(false);
        if (section) {
          set.setSettingsSection(section);
          saveSettingsSection(section);
        }
        set.setSettingsAnchor(anchor ?? null);
        set.setNotificationProjectPath(null);
        set.setSettingsOpen(true);
      });
    },
    [],
  );

  const onOpenSettings = useCallback(() => openSettings(), [openSettings]);
  const onOpenProviderSettings = useCallback(
    () => openSettings("providers"),
    [openSettings],
  );

  const onOpenNotificationSettings = useCallback(
    (path?: string) => {
      openSettings("inbox", "project-notifications");
      settersRef.current.setNotificationProjectPath(path ?? null);
      settersRef.current.setNotificationSettingsRequest(
        (request) => request + 1,
      );
    },
    [openSettings],
  );

  const onOpenInboxIntegrations = useCallback(
    (source: ConnectableInboxSource) => openSettings("inbox", source),
    [openSettings],
  );

  const onCloseSettings = useCallback(() => {
    const returnView = settingsReturnViewRef.current;
    const set = settersRef.current;
    set.setSearchViewOpen(returnView.search);
    set.setInboxViewOpen(returnView.inbox);
    set.setNotesViewOpen(returnView.notes && loadNotesEnabled());
    set.setAutomationsViewOpen(returnView.automations);
    set.setSettingsOpen(false);
  }, []);

  const onSelectSettingsSection = useCallback((section: SettingsSectionId) => {
    settersRef.current.setSettingsSection(section);
    saveSettingsSection(section);
  }, []);

  useEffect(() => {
    const openConnections = () => openSettings("connections");
    window.addEventListener(OPEN_CONNECTIONS_EVENT, openConnections);
    return () =>
      window.removeEventListener(OPEN_CONNECTIONS_EVENT, openConnections);
  }, [openSettings]);

  useEffect(() => {
    const onOpenMcp = () => openSettings("mcp");
    window.addEventListener("kernelcode:open-mcp-settings", onOpenMcp);
    return () =>
      window.removeEventListener("kernelcode:open-mcp-settings", onOpenMcp);
  }, [openSettings]);

  return {
    rememberAppView,
    closeDataViews,
    closeAllViews,
    removeAppView,
    onOpenSearch,
    onLeaveSearch,
    onOpenInbox,
    onLeaveInbox,
    onOpenNotes,
    onLeaveNotes,
    onOpenAutomations,
    onLeaveAutomations,
    openSettings,
    onOpenSettings,
    onOpenProviderSettings,
    onOpenNotificationSettings,
    onOpenInboxIntegrations,
    onCloseSettings,
    onSelectSettingsSection,
  };
}
