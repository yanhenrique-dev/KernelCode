import {
  getArtifact,
  recordArtifactCard,
  saveArtifact,
} from "../../features/artifacts/data/artifacts";
import type { AgentAppHost } from "../../features/agent-app/model/agentApp";
import {
  findMono,
  isMonoSession,
  monoForSession,
  monoLook,
} from "../../features/monos/model/mono";
import {
  habitRunMono,
  isHabitRun,
  loadHabits,
  updateHabits,
} from "../../features/monos/model/monoHabits";
import {
  loadMonoFiles,
  readAgentFile,
  writeAgentFile,
} from "../../features/monos/model/monoFiles";
import { NOTES_CHANGED_EVENT, upsertNote } from "../../features/notes";
import { upsertSession } from "../../features/sessions/data/sessionStore";
import { invoke } from "../../platform/tauri/invoke";
import type { CliLaunchContext } from "./cliLaunchPorts";

/**
 * The content half of the CLI host: worktrees, notes, artifacts, Mono
 * identity/habits and agent files. It never owns session turns, but it does
 * write cards onto the calling session's transcript.
 */
export function createCliLaunchContentHost(
  context: CliLaunchContext,
): Pick<
  AgentAppHost,
  | "worktrees"
  | "createWorktree"
  | "notes"
  | "note"
  | "saveNote"
  | "artifacts"
  | "artifact"
  | "saveArtifact"
  | "postArtifact"
  | "isMono"
  | "isHabitRun"
  | "monoOf"
  | "habits"
  | "agentFiles"
  | "readAgentFile"
  | "writeAgentFile"
> {
  const { sessions, worktrees, sourceTurnId } = context;

  return {
    worktrees: (cwd) => worktrees.list(cwd),
    createWorktree: (cwd, branch, base, existing) =>
      worktrees.create(cwd, branch, base, existing),
    notes: () => invoke("notes_list"),
    note: (id) => invoke("notes_get", { id }),
    saveNote: async (note) => {
      const saved = await upsertNote(note);
      window.dispatchEvent(new Event(NOTES_CHANGED_EVENT));
      return saved;
    },
    artifacts: () => invoke("artifacts_list"),
    artifact: getArtifact,
    saveArtifact,
    postArtifact: async (sessionId, card) => {
      const latest = sessions.ref.current.find(
        (session) => session.id === sessionId,
      );
      const anchor =
        sourceTurnId ??
        latest?.blocks
          .slice()
          .reverse()
          .find((block) => block.role === "user")?.id;
      if (
        !latest ||
        !anchor ||
        !latest.blocks.some((block) => block.id === anchor)
      )
        throw new Error(
          "The artifact's conversation turn is no longer available",
        );
      const updated = recordArtifactCard(latest, anchor, card);
      sessions.ref.current = sessions.ref.current.map((session) =>
        session.id === sessionId ? updated : session,
      );
      sessions.set(sessions.ref.current);
      if (!isHabitRun(sessionId)) await upsertSession(updated);
    },
    isMono: (id) => isMonoSession(id),
    isHabitRun: (id) => isHabitRun(id),
    monoOf: (id) => {
      const mono = monoForSession(id) ?? findMono(habitRunMono(id) ?? "");
      return (
        mono && {
          id: mono.id,
          projects: mono.projects,
          showStartedSessionsInSidebar: mono.showStartedSessionsInSidebar,
          ...(mono.useSidebarFolders
            ? {
                folder: {
                  name: monoLook(mono).name,
                  color: mono.color,
                },
              }
            : {}),
        }
      );
    },
    habits: { load: loadHabits, update: updateHabits },
    agentFiles: (monoId) => loadMonoFiles(monoId),
    readAgentFile: (monoId, path) => readAgentFile(monoId, path),
    writeAgentFile: (monoId, path, text, hash) =>
      writeAgentFile(monoId, path, text, hash),
  };
}
