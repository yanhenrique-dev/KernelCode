import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { useProjectBranchesState } from "../hooks/useProjectBranches";
import { LAYER } from "../../../shared/lib/layers";
import { createWorktree, type Worktree } from "../model/worktrees";
import { prettyCwd } from "../../../shared/lib/paths";
import { Modal, ModalBody, ModalError, ModalFooter, modalButtonGhost, modalButtonPrimary, modalInput } from "../../../shared/ui/Modal";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { Loader } from "../../../shared/ui/icons";

export function CreateWorktreeDialog({
  cwd,
  baseCwd,
  defaultRoot,
  onCreated,
  onCancel,
}: {
  cwd: string;
  baseCwd: string;
  defaultRoot?: string;
  onCreated: (tree: Worktree) => void | Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const { branches } = useProjectBranchesState(baseCwd, true);
  const [name, setName] = useState("");
  const [base, setBase] = useState("HEAD");
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (existing) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [existing]);
  const localBranches = useMemo(
    () =>
      (branches?.branches ?? [])
        .filter((branch) => !branch.remote)
        .map((branch) => ({ value: branch.name, label: branch.name })),
    [branches],
  );
  const baseOptions = useMemo(
    () => [
      {
        value: "HEAD",
        label: t("settings.worktrees.base_head", {
          current: branches?.current ? ` (${branches.current})` : "",
        }),
        keywords: "HEAD current commit",
      },
      ...(branches?.branches ?? []).map((branch) => {
        const ref = branch.remote
          ? `${branch.remote}/${branch.name}`
          : branch.name;
        return { value: ref, label: ref };
      }),
    ],
    [branches, t],
  );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const tree = await createWorktree(baseCwd, name.trim(), base, existing);
      await onCreated(tree);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t("settings.worktrees.create_title")}
      size="sm"
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => void submit(e)}
      >
        <ModalBody>
          <p className="text-[12px] leading-snug text-content/55">
            {t("settings.worktrees.create_intro", { path: prettyCwd(cwd) })}
          </p>
          <div className="flex flex-col gap-1.5 text-[12px] text-content/80">
            <span className="font-medium">
              {t("settings.worktrees.branch_label")}
            </span>
            <SearchableSelect
              label={t("settings.worktrees.branch_type")}
              disabled={busy}
              value={existing ? "existing" : "new"}
              options={[
                {
                value: "new",
                label: t("settings.worktrees.branch_new"),
              },
                {
                value: "existing",
                label: t("settings.worktrees.branch_existing"),
              },
              ]}
              onChange={(value) => {
                setExisting(value === "existing");
                setName("");
              }}
              searchPlaceholder={t("settings.worktrees.search_options")}
              layer={LAYER.dialogPopover}
            />
          </div>
          <div className="flex flex-col gap-1.5 text-[12px] text-content/80">
            <span className="font-medium">
              {existing
                ? t("settings.worktrees.existing_label")
                : t("settings.worktrees.new_name")}
            </span>
            {existing ? (
              <SearchableSelect
                label={t("settings.worktrees.existing_label")}
                value={name}
                disabled={busy}
                options={localBranches}
                onChange={setName}
                placeholder={t("settings.worktrees.choose_branch")}
                searchPlaceholder={t("settings.worktrees.search_local")}
                emptyLabel={t("settings.worktrees.no_branches")}
                layer={LAYER.dialogPopover}
              />
            ) : (
              <input
                ref={input}
                aria-label={t("settings.worktrees.new_name")}
                className={modalInput}
                value={name}
                disabled={busy}
                placeholder={t("settings.worktrees.new_placeholder")}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </div>
          {!existing && (
            <div className="flex flex-col gap-1.5 text-[12px] text-content/80">
              <span className="font-medium">
                {t("settings.worktrees.start_from")}
              </span>
              <SearchableSelect
                label={t("settings.worktrees.start_from")}
                value={base}
                disabled={busy}
                options={baseOptions}
                onChange={setBase}
                searchPlaceholder={t(
                  "settings.worktrees.search_refs",
                )}
                layer={LAYER.dialogPopover}
              />
            </div>
          )}
          {defaultRoot && (
            <p className="break-all text-[11px] text-content/40">
              {t("settings.worktrees.created_in_root", {
                path: prettyCwd(defaultRoot),
              })}
            </p>
          )}
          {error ? <ModalError>{error}</ModalError> : null}
        </ModalBody>
        <ModalFooter>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={modalButtonGhost}
          >
            {t("settings.common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className={modalButtonPrimary}
          >
            {busy && <Loader className="size-3.5 animate-spin motion-reduce:animate-none" />}
            {t("settings.worktrees.create")}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
