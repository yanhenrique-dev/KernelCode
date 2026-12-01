import {
  canAccessAgentAppProject,
  type AgentAppHost,
} from "../../features/agent-app/model/agentApp";
import {
  findMono,
  isMonoSession,
  monoForSession,
} from "../../features/monos/model/mono";
import { habitRunMono } from "../../features/monos/model/monoHabits";
import type { Session } from "../../features/sessions/model/session";
import { groupMonoTurns } from "../../features/sessions/model/transcriptActivity";
import { createCliLaunchContentHost } from "./cliLaunchContentHost";
import { createCliLaunchSessionHost } from "./cliLaunchSessionHost";
import { createCliLaunchTracking } from "./cliLaunchTracking";
import type { CliLaunchContext, CliLaunchPorts } from "./cliLaunchPorts";

/** Freeze the calling session's project scope, turn and bookkeeping. */
export function createCliLaunchContext(
  source: Session,
  ports: CliLaunchPorts,
  worktrees: CliLaunchPorts["worktrees"],
): CliLaunchContext {
  const sourceMono =
    monoForSession(source.id) ?? findMono(habitRunMono(source.id) ?? "");
  const sourceTurn = ports.sessions.turnGen.current.get(source.id) ?? 0;
  const sourceTurns = isMonoSession(source.id)
    ? groupMonoTurns(source.blocks)
    : [];
  const sourceTurnId = sourceTurns[sourceTurns.length - 1]?.[0]?.id;
  const tracking = createCliLaunchTracking({
    source,
    sessionPort: ports.sessions,
    completionBatches: ports.mono.completionBatches,
    turn: sourceTurn,
    turnId: sourceTurnId,
  });

  return {
    source,
    sessions: ports.sessions,
    launch: ports.launch,
    lifecycle: ports.lifecycle,
    worktrees,
    canAccessProject: (cwd) =>
      canAccessAgentAppProject(source, cwd, sourceMono?.projects),
    sourceTurnId,
    tracking,
  };
}

/** The complete host for one CLI request. */
export function createCliLaunchHost(context: CliLaunchContext): AgentAppHost {
  return {
    ...createCliLaunchSessionHost(context),
    ...createCliLaunchContentHost(context),
  };
}
