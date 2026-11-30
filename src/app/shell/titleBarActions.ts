type Options = {
  inset: boolean;
  mono: boolean;
  projectless: boolean;
  /** The project rail is closed, so the sidebar may carry its actions. */
  railClosed: boolean;
  sessionSidebarOpen: boolean;
};

/**
 * Which project-scoped actions the title bar must carry. With the rail closed
 * and the sidebar open, the sidebar's project picker already shows search and
 * new session, so repeating them in the title bar would duplicate the
 * controls. They return only when both the rail and the sidebar are away.
 */
export function titleBarTrailingActions({
  inset,
  mono,
  projectless,
  railClosed,
  sessionSidebarOpen,
}: Options) {
  const sidebarCarriesProjectActions = railClosed && sessionSidebarOpen;
  return {
    showGoToFile:
      (railClosed || inset) && !sessionSidebarOpen && !projectless,
    showNewSession:
      !inset && !mono && !projectless && !sidebarCarriesProjectActions,
  };
}
