import type { Block, Session } from "./session";
import { hasPendingApproval } from "./session";
import { lastActivityBlock } from "./transcriptActivity";

/**
 * Shell-visible identity of a session.
 *
 * Raw `blocks` are excluded: streaming text, reasoning and tool detail are
 * consumed by the pane that owns the session, not by the shell. The block
 * facts below are the cheap projections the shell actually draws — live-agent
 * activity, turn clock, approval/question badges, draft marker and interrupt
 * notice. Every non-block field is included by default, so a new shell-visible
 * field cannot silently stop waking the Workspace.
 */
function blockFacts(blocks: Block[], inFlight: boolean): string {
  // A settled session's live-agent row says "done"; it never draws the last
  // activity. Only a live row needs the activity label to stay in sync.
  const block = inFlight ? lastActivityBlock(blocks) : undefined;
  const preview = block?.tool?.preview;
  const activity = block
    ? [
        block.role,
        block.role === "reasoning" && block.text.trim() ? "thinking" : "",
        block.role === "assistant" && block.text.trim() ? "writing" : "",
        block.role === "handoff" && block.handoff?.status === "preparing"
          ? "handoff"
          : "",
        block.tool?.kind ?? "",
        block.tool?.title ?? "",
        block.text ?? "",
        preview?.path ?? "",
        preview?.fileName ?? "",
        preview?.query ?? "",
        preview?.kind ?? "",
      ].join("\u0002")
    : "-";

  let startedAt = "";
  let durationMs = "";
  for (let index = blocks.length - 1; index >= 0; index--) {
    if (blocks[index].role === "user") {
      startedAt = String(blocks[index].startedAt ?? "");
      durationMs = String(blocks[index].durationMs ?? "");
      break;
    }
  }
  const last = blocks[blocks.length - 1];

  return [
    activity,
    startedAt,
    durationMs,
    last?.role === "system" && last.notice === "interrupt"
      ? "interrupt"
      : "",
    hasPendingApproval(blocks) ? "1" : "0",
    blocks.some((item) => item.role === "user") ? "1" : "0",
    blocks.some((item) => item.draft === true) ? "1" : "0",
  ].join("\u0003");
}

function canonical(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

const cache = new WeakMap<Session, string>();

export function sessionShellDigest(session: Session): string {
  const cached = cache.get(session);
  if (cached !== undefined) return cached;

  const parts: string[] = [];
  for (const key of Object.keys(session).sort()) {
    if (key === "blocks") continue;
    parts.push(`${key}=${canonical((session as Record<string, unknown>)[key])}`);
  }
  const inFlight =
    !session.worktreeRemoved &&
    (!!session.busy ||
      hasPendingApproval(session.blocks) ||
      session.pendingQuestion != null);
  parts.push(`blocks=${blockFacts(session.blocks, inFlight)}`);

  const digest = parts.join("\u0000");
  cache.set(session, digest);
  return digest;
}

/** Structure (ids and order) plus per-session shell state. */
export function sessionsShellSignature(sessions: readonly Session[]): string {
  return sessions
    .map((session) => `${session.id}:${sessionShellDigest(session)}`)
    .join("\u0001");
}
