import { useContext, useEffect, useRef, useState } from "react";
import { NativePopupHost } from "../../../shared/ui/NativePopupHost";
import { useLocale } from "../../../shared/lib/locale";
import { useProjectWorktrees } from "../../source-control/hooks/useProjectWorktrees";
import { Popover } from "../../../shared/ui/Popover";
import { Check, Folder, FolderTree, Settings } from "../../../shared/ui/icons";
import {
  keybindingShortcutLabel,
  keybindingShortcutTokens,
} from "../../settings/model/settings";
import { WORKSPACE_MODE_SHORTCUT } from "./workspacePickerShortcut";
import { ExistingWorktreesMenu } from "./ExistingWorktreesMenu";
import type { WorkspaceMode, Worktree } from "./workspacePickerTypes";

const WORKSPACE_SURFACES =
  "[data-workspace-picker],[data-existing-worktrees-submenu]";
const HOVER_CLOSE_MS = 100;

export function WorkspaceModePicker({
  cwd,
  mode,
  enabled,
  onChange,
  onSelectWorktree,
  onOpenSettings,
  onClose,
  onOpenChange,
  popoverSide = "top",
  initialOpen = false,
}: {
  cwd: string;
  mode: WorkspaceMode;
  enabled: boolean;
  onChange: (mode: WorkspaceMode) => void;
  onSelectWorktree?: (tree: Worktree) => Promise<void>;
  onOpenSettings?: () => void;
  onClose?: () => void;
  initialOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  popoverSide?: "top" | "bottom";
}) {
  const host = useContext(NativePopupHost);
  const { t } = useLocale();
  const [open, setOpen] = useState(initialOpen);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  useEffect(() => () => onOpenChangeRef.current?.(false), []);
  const [worktreeMenu, setWorktreeMenu] = useState(false);
  const [busyPath, setBusyPath] = useState<string>();
  const [pickError, setPickError] = useState<string>();
  const anchor = useRef<HTMLDivElement>(null);
  const worktreeAnchor = useRef<HTMLButtonElement>(null);
  const closeWorktreeTimer = useRef<number | null>(null);
  const { data, error: loadError } = useProjectWorktrees(
    cwd,
    enabled && open && worktreeMenu && !!onSelectWorktree,
  );
  const worktrees =
    data?.worktrees.filter((tree) => !tree.isMain && !tree.missing) ?? [];

  useEffect(() => {
    if (enabled) return;
    setOpen(false);
    setWorktreeMenu(false);
    setBusyPath(undefined);
    setPickError(undefined);
  }, [enabled]);
  useEffect(
    () => () => {
      if (closeWorktreeTimer.current != null) {
        window.clearTimeout(closeWorktreeTimer.current);
      }
    },
    [],
  );

  const dismiss = () => {
    if (closeWorktreeTimer.current != null) {
      window.clearTimeout(closeWorktreeTimer.current);
      closeWorktreeTimer.current = null;
    }
    setOpen(false);
    setWorktreeMenu(false);
    setBusyPath(undefined);
    setPickError(undefined);
    onClose?.();
  };
  const selectWorktree = async (tree: Worktree) => {
    if (!onSelectWorktree || busyPath) return;
    setBusyPath(tree.path);
    setPickError(undefined);
    try {
      await onSelectWorktree(tree);
      dismiss();
    } catch (error) {
      setPickError(String(error));
      setBusyPath(undefined);
    }
  };
  const openWorktreeMenu = () => {
    if (closeWorktreeTimer.current != null) {
      window.clearTimeout(closeWorktreeTimer.current);
      closeWorktreeTimer.current = null;
    }
    setWorktreeMenu(true);
  };
  const closeWorktreeMenu = () => {
    if (closeWorktreeTimer.current != null) {
      window.clearTimeout(closeWorktreeTimer.current);
      closeWorktreeTimer.current = null;
    }
    setWorktreeMenu(false);
    setPickError(undefined);
  };
  const scheduleCloseWorktreeMenu = () => {
    if (closeWorktreeTimer.current != null) {
      window.clearTimeout(closeWorktreeTimer.current);
    }
    closeWorktreeTimer.current = window.setTimeout(() => {
      closeWorktreeTimer.current = null;
      setWorktreeMenu(false);
      setPickError(undefined);
    }, HOVER_CLOSE_MS);
  };
  const label = mode === "worktree" ? t("ws.mode_worktree") : t("ws.current");
  const shortcut = keybindingShortcutLabel(
    "Composer: Toggle Workspace",
    WORKSPACE_MODE_SHORTCUT,
  );
  const shortcutTokens = keybindingShortcutTokens(
    "Composer: Toggle Workspace",
    "Meta+Shift+G Control+Shift+G",
  );
  const Icon = mode === "worktree" ? FolderTree : Folder;

  return (
    <div ref={anchor} className="relative flex min-w-0 shrink-0">
      {!host ? (
        <button
          type="button"
          disabled={!enabled}
          title={
            shortcut ? t("ws.trigger_title", { label, shortcut }) : undefined
          }
          aria-label={t("ws.identity_label", { label })}
          aria-keyshortcuts={shortcutTokens ?? undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (open) {
              dismiss();
              return;
            }
            setOpen(true);
          }}
          className="-ml-1.5 flex h-6 min-w-0 max-w-48 items-center gap-1.5 rounded-md px-1.5 text-[12px] text-content/55 hover:bg-content/8 hover:text-content aria-expanded:bg-content/8 aria-expanded:text-content disabled:opacity-40 disabled:hover:bg-transparent active:scale-[0.97]"
        >
          <Icon className="size-3.5 shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      ) : null}
      <Popover
        open={open}
        anchor={anchor}
        side={popoverSide}
        width={240}
        constrainHeight={false}
        onDismiss={dismiss}
        ignore={WORKSPACE_SURFACES}
        role="dialog"
        aria-label={t("ws.title")}
        data-workspace-picker
        className="overflow-hidden p-1.5"
      >
        <div className="flex items-center justify-between gap-3 px-2 py-1 text-[11px] font-medium text-content/45">
          <span>{t("ws.workspace")}</span>
          {shortcut ? (
            <kbd className="font-sans text-[10px] font-normal text-content/35">
              {shortcut}
            </kbd>
          ) : null}
        </div>
        {(
          [
            ["current", t("ws.current"), Folder],
            ["worktree", t("ws.mode_worktree"), FolderTree],
          ] as const
        ).map(([value, text, RowIcon]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={closeWorktreeMenu}
            onClick={() => {
              onChange(value);
              dismiss();
            }}
            className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-content/8 disabled:opacity-40 ${
              mode === value ? "bg-selection text-content" : "text-content/80"
            }`}
          >
            <RowIcon className="size-4 shrink-0 text-content/55" />
            <span className="flex-1">{text}</span>
            {mode === value ? <Check aria-hidden className="size-3.5" /> : null}
          </button>
        ))}
        {onSelectWorktree ? (
          <ExistingWorktreesMenu
            buttonRef={worktreeAnchor}
            open={open}
            menuOpen={worktreeMenu}
            data={data}
            loadError={loadError}
            worktrees={worktrees}
            busyPath={busyPath}
            pickError={pickError}
            onOpen={openWorktreeMenu}
            onClose={closeWorktreeMenu}
            onScheduleClose={scheduleCloseWorktreeMenu}
            onSelect={(tree) => void selectWorktree(tree)}
          />
        ) : null}
        {onOpenSettings ? (
          <div className="h-9 border-t border-stroke">
            <button
              type="button"
              title={t("ws.open_settings")}
              aria-label={t("ws.open_settings")}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={closeWorktreeMenu}
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="flex h-full w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content/65 hover:bg-content/8 hover:text-content active:scale-[0.98]"
            >
              <Settings
                aria-hidden
                className="size-4 shrink-0 text-content/45"
                strokeWidth={1.75}
              />
              <span className="flex-1">{t("ws.settings_item")}</span>
            </button>
          </div>
        ) : null}
      </Popover>
    </div>
  );
}
