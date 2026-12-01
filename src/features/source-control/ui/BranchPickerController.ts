import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { useProjectBranchesState } from "../hooks/useProjectBranches";
import {
  gitCheckout,
  gitCreateBranch,
  isCheckoutBlockedByChanges,
  notifyGitChanged,
} from "./BranchPickerGit";
import {
  branchRows,
  createRowFor,
  type BranchRow,
  type PendingSwitch,
  type Props,
  type Row,
} from "./BranchPickerModel";

type ControllerOptions = Pick<
  Props,
  | "cwd"
  | "branch"
  | "enabled"
  | "initialOpen"
  | "onDismiss"
  | "onChange"
  | "onClose"
  | "onOpenChange"
>;

/** State, search/filter, keyboard highlight and checkout/create actions. */
export function useBranchPickerController({
  cwd,
  branch,
  enabled = true,
  initialOpen = false,
  onDismiss,
  onChange,
  onClose,
  onOpenChange,
}: ControllerOptions) {
  const [open, setOpen] = useState(initialOpen);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [blocked, setBlocked] = useState<PendingSwitch | null>(null);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [blockedBusy, setBlockedBusy] = useState<"stash" | "commit" | null>(
    null,
  );
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const surfaceOpen = open || creating || blocked !== null;
  useEffect(() => {
    onOpenChange?.(surfaceOpen);
  }, [surfaceOpen, onOpenChange]);
  useEffect(() => () => onOpenChange?.(false), [onOpenChange]);

  const inProject = Boolean(cwd) && cwd !== "~";
  const { branches: projectBranches, settled: branchesSettled } =
    useProjectBranchesState(cwd, inProject);

  const current = branch || projectBranches?.current || null;
  const detached = !branch && !!projectBranches?.detached;

  const dismiss = (restore: boolean) => {
    setOpen(false);
    setCreating(false);
    setQuery("");
    setError(null);
    setBusy(false);
    setBlocked(null);
    setBlockedError(null);
    setBlockedBusy(null);
    onDismiss?.();
    if (restore) onCloseRef.current?.();
  };

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setError(null);
    setActive(0);
  }, [open]);

  useEffect(() => {
    // Popover measures itself off-screen behind `visibility: hidden` before
    // placing it; focusing during that pass is a no-op in real browsers, so
    // wait a frame for the popover to actually be visible.
    if (!open) return;
    const id = requestAnimationFrame(() => search.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    if (enabled) return;
    setOpen(false);
    setCreating(false);
    setQuery("");
    setError(null);
    setBusy(false);
    setBlocked(null);
    setBlockedError(null);
    setBlockedBusy(null);
  }, [enabled]);

  const createRow = createRowFor(
    query,
    projectBranches?.branches ?? [],
  );

  const rows = useMemo(
    (): BranchRow[] =>
      branchRows(
        projectBranches?.branches ?? [],
        query,
        branch || projectBranches?.current,
      ),
    [branch, projectBranches, query],
  );

  useEffect(() => {
    setActive((i) => (rows.length === 0 ? 0 : Math.min(i, rows.length - 1)));
  }, [rows.length]);

  const applySwitch = (pending: PendingSwitch) =>
    pending.kind === "create"
      ? gitCreateBranch(cwd, pending.name)
      : gitCheckout(cwd, pending.name, pending.remote);

  const finishSwitch = () => {
    notifyGitChanged();
    onChangeRef.current?.();
    dismiss(true);
  };

  const failMessage = (err: unknown) =>
    err instanceof Error ? err.message : String(err);

  const run = async (
    pending: PendingSwitch,
    source: "picker" | "dialog" = "picker",
  ) => {
    if (busy || blocked) return;
    setBusy(true);
    setError(null);
    try {
      await applySwitch(pending);
      finishSwitch();
    } catch (err) {
      const message = failMessage(err);
      if (isCheckoutBlockedByChanges(message)) {
        setOpen(false);
        setCreating(false);
        setQuery("");
        setError(null);
        setBusy(false);
        setBlockedError(null);
        setBlockedBusy(null);
        setBlocked(pending);
        return;
      }
      setError(message);
      setBusy(false);
      if (source === "picker") search.current?.focus();
    }
  };

  const resolveBlocked = async (
    kind: "stash" | "commit",
    work: () => Promise<unknown>,
  ) => {
    if (!blocked || blockedBusy) return;
    setBlockedBusy(kind);
    setBlockedError(null);
    try {
      await work();
      await applySwitch(blocked);
      finishSwitch();
    } catch (err) {
      setBlockedError(failMessage(err));
      setBlockedBusy(null);
    }
  };

  const cancelCreating = () => {
    if (busy) return;
    setCreating(false);
    setError(null);
    onCloseRef.current?.();
  };

  const cancelBlocked = () => {
    if (blockedBusy) return;
    setBlocked(null);
    setBlockedError(null);
    onCloseRef.current?.();
  };

  const pick = (row: Row) => {
    if (row.kind === "create") {
      if (!row.name) {
        setOpen(false);
        setQuery("");
        setError(null);
        setCreating(true);
        return;
      }
      void run({ kind: "create", name: row.name });
      return;
    }
    if (row.branch.current) {
      dismiss(true);
      return;
    }
    void run({
      kind: "checkout",
      name: row.branch.name,
      remote: row.branch.remote,
    });
  };

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (rows.length === 0) return;
      setActive((i) => Math.min(rows.length - 1, i + 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (rows.length === 0) return;
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const row = rows[active];
      if (row) {
        pick(row);
        return;
      }
      if (createRow?.name) pick(createRow);
    }
  };

  return {
    open,
    setOpen,
    query,
    setQuery,
    active,
    setActive,
    busy,
    error,
    setError,
    creating,
    blocked,
    blockedError,
    blockedBusy,
    root,
    search,
    current,
    detached,
    inProject,
    branchesSettled,
    createRow,
    rows,
    dismiss,
    run,
    resolveBlocked,
    cancelCreating,
    cancelBlocked,
    pick,
    onSearchKey,
  };
}
