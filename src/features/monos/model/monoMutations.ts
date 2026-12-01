import { projectKey, rebasePath } from "../../../shared/lib/paths";
import { removeMonoBackground } from "./monoBackground";
import { listMonos, saveRoster, uniqueProjects } from "./monoStorage";
import type { Mono } from "./monoTypes";

export function updateMono(
  id: string,
  change: (mono: Mono) => Mono,
): Mono | undefined {
  const roster = listMonos();
  const index = roster.findIndex((mono) => mono.id === id);
  if (index < 0) return undefined;
  const next = change(roster[index]);
  if (!next.name?.trim()) delete next.name;
  if (!next.instructions?.trim()) delete next.instructions;
  next.projects = uniqueProjects(next.projects);
  roster[index] = next;
  saveRoster(roster);
  return next;
}

/** Forgets the Mono and its background. Its folder of files stays on disk. */
export function removeMono(id: string): void {
  removeMonoBackground(id);
  saveRoster(listMonos().filter((mono) => mono.id !== id));
}

/**
 * Puts the given Monos in this order. Given only some, as a project's list
 * is, they swap among their own places and the rest stay where they are.
 */
export function reorderMonos(ids: readonly string[]): void {
  const roster = listMonos();
  const byId = new Map(roster.map((mono) => [mono.id, mono]));
  // A repeated id must not take another Mono's place in the roster.
  const ordered = [...new Set(ids)].flatMap((id) => byId.get(id) ?? []);
  const moved = new Set(ordered.map((mono) => mono.id));
  let next = 0;
  saveRoster(
    roster.map((mono) => {
      if (!moved.has(mono.id)) return mono;
      // Every id in `moved` came from `ordered`; the fallback keeps this total
      // if storage changes between the two reads instead of asserting it.
      return ordered[next++] ?? mono;
    }),
  );
}

export function saveMonoName(monoId: string, name: string): void {
  updateMono(monoId, (mono) => ({ ...mono, name }));
}

export function saveMonoMascot(monoId: string, mascot: string): void {
  updateMono(monoId, (mono) => ({ ...mono, mascot }));
}

export function addMonoProject(monoId: string, path: string): void {
  updateMono(monoId, (mono) => ({
    ...mono,
    projects: [...mono.projects, path],
  }));
}

export function removeMonoProject(monoId: string, path: string): void {
  const key = projectKey(path);
  updateMono(monoId, (mono) => ({
    ...mono,
    projects: mono.projects.filter((project) => projectKey(project) !== key),
  }));
}

/**
 * Move every roster entry's project paths after the filesystem resolver finds
 * a renamed folder, so the Mono keeps working on the project it was given.
 */
export function rebaseMonoProjects(from: string, to: string): void {
  const roster = listMonos();
  let changed = false;
  const next = roster.map((mono) => {
    const projects = uniqueProjects(
      mono.projects.map((project) => rebasePath(project, from, to)),
    );
    const same =
      projects.length === mono.projects.length &&
      projects.every((project, index) => project === mono.projects[index]);
    if (same) return mono;
    changed = true;
    return { ...mono, projects };
  });
  if (changed) saveRoster(next);
}
