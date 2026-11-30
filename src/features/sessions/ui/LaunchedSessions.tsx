import type { LaunchedSessionView } from "../../monos/model/monoSpawnedSessions";
import { LaunchedSessionCard } from "../../monos/ui/LaunchedSessionCard";
import type { Block, MonoSpawnedSession } from "../model/session";

type Props = {
  launches: readonly MonoSpawnedSession[];
  turnId: string;
  turn: Block[];
  launchedSessions?: ReadonlyMap<string, LaunchedSessionView>;
  openSessionId?: string;
  onOpenSession?: (
    turnId: string,
    blocks: Block[],
    sessionId: string,
  ) => void;
  spacing: string;
};

/** The cards for the sessions a Mono turn launched, under the reply that launched them. */
export function LaunchedSessions({
  launches,
  turnId,
  turn,
  launchedSessions,
  openSessionId,
  onOpenSession,
  spacing,
}: Props) {
  return (
    <div
      data-launched-sessions
      className={`flex flex-col gap-2 px-4 pt-1 ${spacing}`}
    >
      {launches.map((launch) => (
        <LaunchedSessionCard
          key={launch.sessionId}
          launch={launch}
          view={launchedSessions?.get(launch.sessionId)}
          open={openSessionId === launch.sessionId}
          onOpen={
            onOpenSession
              ? () => onOpenSession(turnId, turn, launch.sessionId)
              : undefined
          }
        />
      ))}
    </div>
  );
}
