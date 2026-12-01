import { useEffect, useRef, useState } from "react";
import { Popover } from "../../../shared/ui/Popover";
import {
  Check,
  ChevronDown,
  FolderTree,
  GitBranch,
} from "../../../shared/ui/icons";
import type { GitDiffIndex } from "../../../platform/tauri/fs";
import { prettyCwd, projectKey, projectName } from "../../../shared/lib/paths";
import { useProjectAppearance } from "../../projects/hooks/useProjectAppearance";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useLocale } from "../../../shared/lib/locale";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import {
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import type { SessionProject } from "./MonoChangesViewProjects";

/**
 * Every project the work landed in, as a tab with its logo or mascot. A
 * project whose changes span several checkouts gets a chevron that switches
 * between them.
 */
export function MonoChangesViewTabs({
  projects,
  selected,
  indexes,
  onSelect,
}: {
  projects: SessionProject[];
  selected: SessionProject;
  indexes: ReadonlyMap<string, GitDiffIndex | null>;
  onSelect: (root: string) => void;
}) {
  const { groupLabels, groupColors, groupCustomColors, groupMascots } =
    useProjectAppearance();
  const groupLogos = useTabGroupLogos();
  const { t } = useLocale();
  // The checkout last opened in each project, so its tab returns there.
  const [lastRoots, setLastRoots] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  useEffect(() => {
    setLastRoots((previous) =>
      previous.get(selected.main) === selected.root
        ? previous
        : new Map(previous).set(selected.main, selected.root),
    );
  }, [selected.main, selected.root]);
  const groups = new Map<string, SessionProject[]>();
  for (const entry of projects) {
    groups.set(entry.main, [...(groups.get(entry.main) ?? []), entry]);
  }
  return (
    <div
      role="tablist"
      aria-label={t("inbox.filter.projects")}
      // Sideways only, with the native bounce at either end.
      className="flex h-9 shrink-0 items-center gap-px overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-stroke px-2"
    >
      {[...groups].map(([main, checkouts]) => {
        const key = projectKey(main);
        const seed = projectName(main);
        const label = resolveTabGroupLabel(key, groupLabels, seed);
        const logoPath = resolveTabGroupLogo(key, groupLogos);
        const active = main === selected.main;
        const count = checkouts.reduce(
          (total, entry) => total + entry.files.length,
          0,
        );
        const target =
          checkouts.find(
            (entry) => entry.root === (active ? selected.root : lastRoots.get(main)),
          ) ?? checkouts[0];
        return (
          <div
            key={main}
            className={`flex h-6 shrink-0 items-center gap-0.5 rounded-md text-[12px] leading-none ${
              active
                ? "bg-selection text-content"
                : "text-content/50 hover:text-content/80"
            } ${checkouts.length > 1 ? "pr-1" : ""}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              title={target.root}
              data-mono-project={main}
              onClick={() => onSelect(target.root)}
              className={`flex h-full items-center gap-1.5 pl-2 ${
                checkouts.length > 1 ? "" : "pr-2"
              }`}
            >
              {logoPath ? (
                <ProjectLogoIcon
                  path={logoPath}
                  className="size-3.5 shrink-0 rounded-sm"
                  imageClassName="size-3.5"
                />
              ) : (
                <ProjectMascot
                  project={seed}
                  color={resolveTabGroupColor(
                    key,
                    groupColors,
                    groupCustomColors,
                    seed,
                  )}
                  name={resolveTabGroupMascot(key, groupMascots)}
                  className="size-4 shrink-0"
                />
              )}
              <span className="max-w-40 truncate">{label}</span>
              {count > 0 ? (
                <span className="tabular-nums text-content/40">{count}</span>
              ) : null}
            </button>
            {checkouts.length > 1 ? (
              <CheckoutPicker
                project={label}
                checkouts={checkouts}
                selected={active ? selected.root : undefined}
                indexes={indexes}
                onSelect={onSelect}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The checkouts of one project that hold changes, like the sidebar's working-copy switcher. */
function CheckoutPicker({
  project,
  checkouts,
  selected,
  indexes,
  onSelect,
}: {
  project: string;
  checkouts: SessionProject[];
  selected?: string;
  indexes: ReadonlyMap<string, GitDiffIndex | null>;
  onSelect: (root: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-label={t("mono.changes.switch_copy", { name: project })}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid size-4.5 place-items-center rounded text-content/45 hover:bg-content/8 hover:text-content aria-expanded:bg-content/8"
      >
        <ChevronDown aria-hidden className="size-3" />
      </button>
      <Popover
        open={open}
        anchor={anchor}
        side="bottom"
        align="start"
        width={260}
        maxHeight={320}
        onDismiss={() => setOpen(false)}
        role="listbox"
        aria-label={t("mono.changes.working_copies", { name: project })}
        className="overflow-y-auto overscroll-none p-1.5"
      >
        {checkouts.map(({ root, main, files }) => {
          const branch = indexes.get(root)?.branch;
          return (
            <button
              key={root}
              type="button"
              role="option"
              aria-selected={root === selected}
              title={root}
              onClick={() => {
                onSelect(root);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-content/5"
            >
              {root === main ? (
                <GitBranch aria-hidden className="size-3.5 shrink-0 text-content/50" />
              ) : (
                <FolderTree aria-hidden className="size-3.5 shrink-0 text-content/50" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px]">
                  {branch ?? projectName(root)}
                </span>
                <span className="block truncate text-[10px] text-content/40">
                  {root === main
                    ? t("mono.changes.project_folder")
                    : prettyCwd(root)}
                </span>
              </span>
              {files.length > 0 ? (
                <span className="shrink-0 text-[11px] tabular-nums text-content/40">
                  {files.length}
                </span>
              ) : null}
              {root === selected ? <Check aria-hidden className="size-3.5 shrink-0" /> : null}
            </button>
          );
        })}
      </Popover>
    </>
  );
}
