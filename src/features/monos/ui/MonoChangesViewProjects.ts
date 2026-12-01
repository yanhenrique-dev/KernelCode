import { useEffect, useState } from "react";
import { gitLocateFiles, subscribeGitChanged } from "../../../platform/tauri/fs";
import {
  sessionCheckpointStatus,
  subscribeReviewChanged,
} from "../../sessions/model/checkpoint";
import type { MonoProjectFile } from "./monoProjectCommitTypes";

/** The subset of the worktree model this grouping needs. */
export type ListWorktrees = (root: string) => Promise<{
  worktrees: readonly { path: string; isMain: boolean }[];
}>;

/**
 * A checkout with changes, and the project folder it is a worktree of. A
 * project attached to the Mono is listed too, as a placeholder, while the
 * work hasn't touched it.
 */
export type SessionProject = {
  root: string;
  main: string;
  files: MonoProjectFile[];
  placeholder?: boolean;
};

/** A path inside `folder`, so locating it finds the checkout `folder` is in. */
const folderProbe = (folder: string) =>
  `${folder.replace(/\/+$/, "")}/.kernelcode-probe`;

const mainCheckouts = new Map<string, Promise<string>>();

/** The project folder a checkout belongs to; a worktree resolves to its main checkout. */
function mainCheckout(
  root: string,
  listWorktrees: ListWorktrees,
): Promise<string> {
  let main = mainCheckouts.get(root);
  if (!main) {
    main = listWorktrees(root).then(
      ({ worktrees }) => worktrees.find((tree) => tree.isMain)?.path ?? root,
      () => root,
    );
    mainCheckouts.set(root, main);
  }
  return main;
}

type SessionProjects = { projects: SessionProject[]; outside: string[] };

/** The last grouping per session, so switching back to a Mono opens on it. */
const sessionProjectsCache = new Map<string, SessionProjects>();

/**
 * Group the session's changed files by the repository that holds them. A
 * project stays listed after its files are committed so it can still be pushed.
 */
export function useMonoChangesViewProjects(
  sessionId: string,
  cwd: string,
  attachedProjects: readonly string[],
  listWorktrees: ListWorktrees,
): SessionProjects & { loaded: boolean; error: string | null } {
  const attachedKey = attachedProjects.join("\n");
  const key = `${sessionId}\n${cwd}\n${attachedKey}`;
  const [state, setState] = useState<SessionProjects & { key: string }>(() => ({
    key,
    ...(sessionProjectsCache.get(key) ?? { projects: [], outside: [] }),
  }));
  const [loadedKey, setLoadedKey] = useState<string | null>(() =>
    sessionProjectsCache.has(key) ? key : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cached = sessionProjectsCache.get(key);
    setState({ key, ...(cached ?? { projects: [], outside: [] }) });
    setLoadedKey(cached ? key : null);
    setError(null);
    if (!cwd || cwd === "~") return;
    const attached = attachedKey ? attachedKey.split("\n") : [];
    let disposed = false;
    let generation = 0;
    const load = () => {
      const current = ++generation;
      void sessionCheckpointStatus(sessionId, cwd)
        .then(async ({ files }) => {
          const located = await gitLocateFiles([
            ...attached.map(folderProbe),
            ...files.map((file) => file.path),
          ]);
          const attachedLocations = located.slice(0, attached.length);
          const locations = located.slice(attached.length);
          const roots = [
            ...new Set(
              located.flatMap((location) => location?.root ?? []),
            ),
          ];
          const mains = new Map(
            await Promise.all(
              roots.map(async (root) => [root, await mainCheckout(root, listWorktrees)] as const),
            ),
          );
          if (disposed || current !== generation) return;
          setError(null);
          const byRoot = new Map<string, MonoProjectFile[]>();
          const outside: string[] = [];
          files.forEach((file, index) => {
            const location = locations[index];
            if (!location) {
              outside.push(file.path);
              return;
            }
            const group = byRoot.get(location.root) ?? [];
            group.push({ file, relative: location.relative });
            byRoot.set(location.root, group);
          });
          const previous = (
            sessionProjectsCache.get(key)?.projects ?? []
          ).filter((project) => !project.placeholder);
          const projects = previous.map((project) => ({
            ...project,
            files: byRoot.get(project.root) ?? [],
          }));
          for (const [root, group] of byRoot) {
            if (!previous.some((project) => project.root === root)) {
              projects.push({ root, main: mains.get(root) ?? root, files: group });
            }
          }
          for (const location of attachedLocations) {
            const root = location?.root;
            if (!root || projects.some((project) => project.root === root))
              continue;
            projects.push({
              root,
              main: mains.get(root) ?? root,
              files: [],
              placeholder: true,
            });
          }
          sessionProjectsCache.set(key, { projects, outside });
          setState({ key, projects, outside });
        })
        .catch((caught: unknown) => {
          if (!disposed && current === generation)
            setError(caught instanceof Error ? caught.message : String(caught));
        })
        .finally(() => {
          if (!disposed && current === generation) setLoadedKey(key);
        });
    };
    load();
    const unsubscribeReview = subscribeReviewChanged((changed) => {
      if (!changed || changed === sessionId) load();
    });
    const unsubscribeGit = subscribeGitChanged(load);
    return () => {
      disposed = true;
      unsubscribeReview();
      unsubscribeGit();
    };
  }, [key, sessionId, cwd, attachedKey, listWorktrees]);

  // Before the effect catches up with a switch, show the new session's cache.
  const current =
    state.key === key
      ? state
      : (sessionProjectsCache.get(key) ?? { projects: [], outside: [] });
  return {
    projects: current.projects,
    outside: current.outside,
    loaded: loadedKey === key || sessionProjectsCache.has(key),
    error,
  };
}
