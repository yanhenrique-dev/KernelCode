import { useEffect, useRef, useState } from "react";
import { useProjectWorktrees } from "../hooks/useProjectWorktrees";
import { useWorktreeFocus, type WorktreeFocus } from "../model/worktreeFocus";
import { pathKey, prettyCwd } from "../../../shared/lib/paths";
import { useLocale } from "../../../shared/lib/locale";
import type {
  WorktreeSwitcherProject,
  WorktreeSwitcherRow,
} from "./sidebarWorktreeSwitcherTypes";

type CreateWorktree = (
  cwd: string,
  branch: string,
  base: string,
  existing: boolean,
) => Promise<{ path: string; branch: string | null }>;

/** Owns the switcher's menu and picker state, the worktree rows they paint and
 * the create/switch commands those rows run. */
export function useSidebarWorktreeSwitcher({
  cwd,
  project,
  worktrees: worktreesEnabled = true,
  createWorktree,
  onSelect,
  pending = false,
  switchError,
}: {
  cwd: string;
  project?: WorktreeSwitcherProject;
  worktrees?: boolean;
  /** Injected so the switcher stays the only module importing the model. */
  createWorktree: CreateWorktree;
  onSelect?: (focus?: WorktreeFocus) => void;
  pending?: boolean;
  switchError?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const [creationError, setCreationError] = useState<string>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const worktreeRow = useRef<HTMLButtonElement>(null);
  const projectRow = useRef<HTMLButtonElement>(null);
  const projectSettingsRow = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLButtonElement>(null);
  const focus = useWorktreeFocus(cwd);
  const { data, error, refresh } = useProjectWorktrees(cwd, worktreesEnabled);
  // The project folder is the default, unfocused entry; missing worktrees
  // cannot be opened, so they are left out.
  const main = data?.worktrees.find((tree) => tree.isMain);
  const worktrees =
    data?.worktrees.filter((tree) => !tree.isMain && !tree.missing) ?? [];
  const createName = query.trim();
  const normalizedQuery = createName.toLocaleLowerCase();
  const rows: WorktreeSwitcherRow[] = [
    {
      path: main?.path ?? cwd,
      branch: main?.branch ?? null,
      isMain: true,
      label: main?.branch ?? t("ws.project_folder"),
      detail: t("git.worktree.project_folder_all"),
    },
    ...worktrees.map((tree) => ({
      path: tree.path,
      branch: tree.branch,
      isMain: false,
      label:
        tree.branch ??
        t("settings.worktrees.picker_detached_row", {
          hash: tree.head.slice(0, 7),
        }),
      detail: prettyCwd(tree.path),
    })),
  ].filter((tree) =>
    `${tree.label}\n${tree.detail}\n${tree.path}`
      .toLocaleLowerCase()
      .includes(normalizedQuery),
  );
  const activeIndex = Math.min(active, Math.max(0, rows.length - 1));
  const activePath = rows[activeIndex]?.path;
  const canCreate = !!data && !error && !!createName && rows.length === 0;

  const closeProjectSettings = () => {
    if (project?.projectSettingsOpen) project.onCloseProjectSettings?.();
  };

  const openProjectSettings = () => {
    if (query) return;
    setOpen(false);
    setProjectPickerOpen(false);
    if (projectSettingsRow.current && !project?.projectSettingsOpen)
      project?.onOpenProjectSettings?.(projectSettingsRow.current);
  };

  const closePicker = () => {
    closeProjectSettings();
    setOpen(false);
    setMenuOpen(false);
    setProjectPickerOpen(false);
    setQuery("");
    setActive(0);
    setCreationError(undefined);
  };

  const openPicker = () => {
    closeProjectSettings();
    setProjectPickerOpen(false);
    setOpen(true);
    setQuery("");
    setActive(0);
    setCreationError(undefined);
    void refresh();
  };

  useEffect(() => {
    if (!open || creating) return;
    search.current?.focus();
    const frame = requestAnimationFrame(() => search.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, creating]);

  useEffect(() => {
    if (open) activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, activePath]);

  const pick = (tree: WorktreeSwitcherRow) => {
    if (creating) return;
    onSelect?.(
      tree.isMain ? undefined : { path: tree.path, branch: tree.branch },
    );
    closePicker();
  };

  const create = async () => {
    if (!canCreate || creating) return;
    setCreating(true);
    setCreationError(undefined);
    try {
      const tree = await createWorktree(
        focus?.path ?? cwd,
        createName,
        "HEAD",
        false,
      );
      await refresh();
      onSelect?.({ path: tree.path, branch: tree.branch });
      closePicker();
    } catch (err) {
      setCreationError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  // A deleted worktree cannot stay focused, or new sessions would start there.
  useEffect(() => {
    if (
      focus &&
      !pending &&
      !switchError &&
      data &&
      !data.worktrees.some(
        (tree) =>
          !tree.isMain &&
          !tree.missing &&
          pathKey(tree.path) === pathKey(focus.path),
      )
    )
      onSelect?.(undefined);
  }, [cwd, data, focus, onSelect, pending, switchError]);

  useEffect(() => {
    if (!switchError) return;
    setOpen(true);
    if (project) setMenuOpen(true);
  }, [switchError, project]);

  const focused =
    focus &&
    worktrees.find((tree) => pathKey(tree.path) === pathKey(focus.path));
  const title = focus
    ? (focused?.branch ?? focus.branch ?? t("ws.detached_worktree"))
    : t("ws.title");
  const worktreeTitle = focus
    ? `${focus.branch ?? t("ws.detached_short")}\n${prettyCwd(focus.path)}`
    : (main?.branch ?? t("ws.project_folder"));

  const dismissPicker = () => {
    if (!creating) closePicker();
  };

  const togglePicker = () => {
    if (open) closePicker();
    else openPicker();
  };

  const openMenu = () => setMenuOpen(true);

  /** Opens the project picker flyout from the project menu row. */
  const openProjectPicker = (closeSettings = true) => {
    setOpen(false);
    if (closeSettings) closeProjectSettings();
    setProjectPickerOpen(true);
  };

  /** The settings row collapses both flyouts on hover. */
  const collapseForSettings = () => {
    if (!query) setOpen(false);
    setProjectPickerOpen(false);
    closeProjectSettings();
  };

  const openSettings = () => {
    closePicker();
    project?.onOpenSettings?.();
  };

  const changeQuery = (value: string) => {
    setQuery(value);
    setActive(0);
    setCreationError(undefined);
  };

  return {
    anchor,
    worktreeRow,
    projectRow,
    projectSettingsRow,
    search,
    activeOption,
    open,
    menuOpen,
    projectPickerOpen,
    query,
    creating,
    creationError,
    data,
    error,
    rows,
    activeIndex,
    canCreate,
    createName,
    focus,
    focused,
    main,
    title,
    worktreeTitle,
    closePicker,
    openPicker,
    togglePicker,
    dismissPicker,
    openMenu,
    openProjectPicker,
    collapseForSettings,
    openSettings,
    openProjectSettings,
    changeQuery,
    changeActive: setActive,
    pick,
    create,
  };
}
