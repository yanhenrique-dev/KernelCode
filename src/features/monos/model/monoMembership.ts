import { projectKey } from "../../../shared/lib/paths";
import type { Mono } from "./monoTypes";
import { listMonos } from "./monoStorage";
import { updateMono } from "./monoMutations";

export function findMono(id: string): Mono | undefined {
  return listMonos().find((mono) => mono.id === id);
}

/** The Mono whose conversation this is. */
export function monoForSession(sessionId: string): Mono | undefined {
  return listMonos().find((mono) => mono.sessionId === sessionId);
}

export function isMonoSession(sessionId: string): boolean {
  return !!monoForSession(sessionId);
}

/** Whether the Mono has been given this project. */
export function monoWorksOn(
  mono: Pick<Mono, "projects">,
  path: string,
): boolean {
  const key = projectKey(path);
  return mono.projects.some((project) => projectKey(project) === key);
}

export function saveMonoSessionId(monoId: string, sessionId: string): void {
  updateMono(monoId, (mono) => ({ ...mono, sessionId }));
}
