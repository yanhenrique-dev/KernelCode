import {
  useCallback,
  useEffect,
  useState,
  type ComponentProps,
} from "react";
import { FileDiff } from "../../../shared/ui/icons";
import type { GitDiffIndex } from "../../../platform/tauri/fs";
import { projectName } from "../../../shared/lib/paths";
import type { HarnessId } from "../../sessions/model/session";
import { useLocale } from "../../../shared/lib/locale";
import { EmptyState } from "./monoPanelParts";
import { listWorktrees } from "../../source-control/model/worktrees";
import {
  MonoProjectCommit,
  useProjectIndex,
} from "./MonoProjectCommit";
import { MonoChangesViewDiff } from "./MonoChangesViewDiff";
import { useMonoChangesViewProjects } from "./MonoChangesViewProjects";
import { MonoChangesViewTabs } from "./MonoChangesViewTabs";

/** What the chat asked the view to show; a new object re-applies it. */
export type MonoChangesRequest = { path?: string };

/**
 * A Mono's session changes, one tab per project they landed in, each with
 * its commit and push.
 */
export function MonoChangesView({
  sessionId,
  cwd,
  request,
  textHarness,
  agentName,
  attachedProjects,
}: {
  sessionId: string;
  cwd: string;
  request: MonoChangesRequest;
  textHarness?: HarnessId;
  /** The Mono, named in the empty state. */
  agentName: string;
  /** Projects given to the Mono; each has a tab even before it has changes. */
  attachedProjects: readonly string[];
}) {
  const { t } = useLocale();
  const { projects, outside, loaded, error } = useMonoChangesViewProjects(
    sessionId,
    cwd,
    attachedProjects,
    listWorktrees,
  );
  const [focusPath, setFocusPath] = useState(request.path);
  const [selectedRoot, setSelectedRoot] = useState<string | null>(null);
  const project =
    projects.find((entry) => entry.root === selectedRoot) ??
    (focusPath
      ? projects.find((entry) =>
          entry.files.some((item) => item.file.path === focusPath),
        )
      : undefined) ??
    projects[0];
  const [indexes, setIndexes] = useState<ReadonlyMap<string, GitDiffIndex | null>>(new Map());
  const updateIndex = useCallback((root: string, index: GitDiffIndex | null) => {
    setIndexes((previous) => previous.get(root) === index ? previous : new Map(previous).set(root, index));
  }, []);

  // A changed file, open with its changes over its checkout's list until Back.
  const [diff, setDiff] = useState<{ root: string; path: string } | null>(null);

  useEffect(() => {
    setFocusPath(request.path);
    setDiff(null);
    if (request.path) setSelectedRoot(null);
  }, [request]);
  useEffect(() => setDiff(null), [sessionId, cwd]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-mono-changes>
      {diff ? (
        <MonoChangesViewDiff
          root={diff.root}
          path={diff.path}
          onBack={() => setDiff(null)}
        />
      ) : null}
      {project && !diff ? (
        <MonoChangesViewTabs
          projects={projects}
          selected={project}
          indexes={indexes}
          onSelect={setSelectedRoot}
        />
      ) : null}
      {project ? (
        <div className="relative min-h-0 flex-1" hidden={!!diff}>
          {/* Every checkout stays mounted so its draft survives a switch. */}
          {projects.map((entry) => (
            <div
              key={`${sessionId}:${cwd}:${entry.root}`}
              role="tabpanel"
              aria-label={t("mono.changes.commit_aria", {
                name: projectName(entry.root),
              })}
              hidden={entry.root !== project.root}
              className="absolute inset-0 flex h-full flex-col"
            >
              <ProjectCommit
                sessionId={sessionId}
                cwd={cwd}
                root={entry.root}
                files={entry.files}
                onIndex={updateIndex}
                textHarness={textHarness}
                onOpenFile={(path) => setDiff({ root: entry.root, path })}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* With no repository at all there's nothing to commit to. */}
          {loaded && !error ? (
            <EmptyState icon={FileDiff}>
              {outside.length > 0
                ? t("mono.changes.outside_repo")
                : t("mono.changes.empty_no_project", { name: agentName })}
            </EmptyState>
          ) : null}
        </div>
      )}
      {error ? (
        <p role="alert" className="shrink-0 border-t border-stroke px-4 py-2 text-[12px] text-red-400">
          {t("mono.changes.load_error", { error })}
        </p>
      ) : null}
    </div>
  );
}

/** Each checkout stays mounted so its draft, selection and actions survive a switch. */
function ProjectCommit({
  onIndex,
  ...props
}: Omit<ComponentProps<typeof MonoProjectCommit>, "index" | "reloadIndex"> & {
  onIndex: (root: string, index: GitDiffIndex | null) => void;
}) {
  const { index, reload } = useProjectIndex(props.root);
  useEffect(() => onIndex(props.root, index), [props.root, index, onIndex]);
  return <MonoProjectCommit {...props} index={index} reloadIndex={reload} />;
}
