import { buildDeterministicHandoff, stripGoalSections } from "./handoffBrief";
import type {
  Block,
  HandoffMeta,
  HarnessId,
  Session,
} from "./session";

export function lastHandoffBlock(blocks: Block[]): Block | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i].role === "handoff") return blocks[i];
  }
  return undefined;
}

export function isPreparingHandoff(session: Session): boolean {
  return session.blocks.some(
    (block) =>
      block.role === "handoff" && block.handoff?.status === "preparing",
  );
}

export function pendingHandoff(session: Session): {
  from: HarnessId;
  to: HarnessId;
  text: string;
} | null {
  const last = lastHandoffBlock(session.blocks);
  if (!last?.handoff?.pending || last.handoff.status !== "ready") return null;
  const text = last.text.trim() || buildDeterministicHandoff(session);
  if (!text.trim()) return null;
  return { from: last.handoff.from, to: last.handoff.to, text };
}

export function appendPreparingHandoff(
  session: Session,
  from: HarnessId,
  to: HarnessId,
): Session {
  return appendHandoffBlock(session, {
    from,
    to,
    status: "preparing",
    text: "",
    pending: false,
  });
}

export function appendReadyHandoff(
  session: Session,
  from: HarnessId,
  to: HarnessId,
  text: string,
): Session {
  return appendHandoffBlock(session, {
    from,
    to,
    status: "ready",
    text,
    pending: true,
  });
}

export function completeHandoff(session: Session, text: string): Session {
  const last = lastHandoffBlock(session.blocks);
  if (!last?.handoff) return session;
  const brief = stripGoalSections(text) || buildDeterministicHandoff(session);
  return patchHandoff(
    session,
    last.id,
    { ...last.handoff, status: "ready", pending: true },
    brief,
  );
}

/** User messages already on the transcript after the last handoff divider. */
export function userMessagesAfterHandoff(session: Session): string[] {
  const last = lastHandoffBlock(session.blocks);
  if (!last) return [];
  const start = session.blocks.findIndex((block) => block.id === last.id);
  if (start < 0) return [];
  return session.blocks
    .slice(start + 1)
    .filter((block) => block.role === "user")
    .map((block) => (block.ciContext || block.text).trim())
    .filter(Boolean);
}

export function consumeHandoff(session: Session): Session {
  const last = lastHandoffBlock(session.blocks);
  if (!last?.handoff?.pending) return session;
  return patchHandoff(session, last.id, { ...last.handoff, pending: false });
}

function appendHandoffBlock(
  session: Session,
  input: HandoffMeta & { text: string },
): Session {
  return {
    ...session,
    blocks: [
      ...session.blocks,
      {
        id: crypto.randomUUID(),
        role: "handoff",
        text: input.text,
        handoff: {
          from: input.from,
          to: input.to,
          status: input.status,
          ...(input.pending ? { pending: true } : {}),
        },
      },
    ],
  };
}

function patchHandoff(
  session: Session,
  id: string,
  handoff: HandoffMeta,
  text?: string,
): Session {
  return {
    ...session,
    blocks: session.blocks.map((block) => {
      if (block.id !== id) return block;
      return {
        ...block,
        ...(text != null ? { text } : {}),
        handoff,
      };
    }),
  };
}
