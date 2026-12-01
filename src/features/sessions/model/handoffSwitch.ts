import { lastHandoffBlock } from "./handoffBlocks";
import type { ComposerSwitchPlan } from "./handoffTypes";
import type {
  Block,
  HarnessId,
  PendingHarnessSwitch,
  Session,
} from "./session";

export function planComposerSwitch(
  session: Session,
  next: HarnessId,
): ComposerSwitchPlan {
  if (session.harness === next) return { kind: "model" };
  if (session.pendingSwitch && next === session.pendingSwitch.from) {
    return {
      kind: "revert",
      ...(session.pendingSwitch.fromProviderSessionId
        ? {
            restoreProviderSessionId:
              session.pendingSwitch.fromProviderSessionId,
          }
        : {}),
      ...(session.pendingSwitch.fromProviderAccountId
        ? {
            restoreProviderAccountId:
              session.pendingSwitch.fromProviderAccountId,
          }
        : {}),
    };
  }
  if (
    !session.blocks.some((block) => block.role === "user") &&
    !session.pendingSwitch
  ) {
    return { kind: "empty", forget: session.harness };
  }
  return {
    kind: "arm",
    pending: session.pendingSwitch ?? {
      from: session.harness,
      fromModel: session.model,
      fromSettings: session.modelSettings,
      ...(session.usageLimit ? { skipOutgoingRecap: true } : {}),
      ...(session.providerSessionId
        ? { fromProviderSessionId: session.providerSessionId }
        : {}),
      ...(session.providerAccountId
        ? { fromProviderAccountId: session.providerAccountId }
        : {}),
    },
  };
}

export function sessionChildHarnesses(session: Session): HarnessId[] {
  const ids = new Set<HarnessId>([session.harness]);
  if (session.pendingSwitch) ids.add(session.pendingSwitch.from);
  const last = lastHandoffBlock(session.blocks)?.handoff;
  if (last?.status === "preparing") ids.add(last.from);
  return [...ids];
}

/** Provider switches retire the old thread. */
export function pendingComposerSwitch(
  session: Session,
): PendingHarnessSwitch | null {
  const pending = session.pendingSwitch;
  return pending && pending.from !== session.harness ? pending : null;
}

/** Session as of the end of this turn, so a later turn is not in the recap. */
export function sessionThroughTurn(session: Session, turn: Block[]): Session {
  const lastId = turn[turn.length - 1]?.id;
  if (!lastId) return session;
  const end = session.blocks.findIndex((block) => block.id === lastId);
  if (end < 0) return session;
  return { ...session, blocks: session.blocks.slice(0, end + 1) };
}
