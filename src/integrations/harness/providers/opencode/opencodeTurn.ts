import type { SendTurnInput } from "../../core/types";
import { OpenCodeHttpError } from "./opencodeClient";
import { toOpenCodePromptParts } from "./opencodeProtocol";
import { clearActiveTurnIfCurrent } from "./opencodeV2Events";
import {
  armTurnWatchdog,
  settlePendingTurn,
  stopTurnWatchdog,
  type Live,
} from "./opencodeLive";
import { admitAwaitedInbox } from "./opencodeInbox";

const COMPACTION_TIMEOUT_MS = 30 * 60_000;
/** A command that never emits a terminal event must not hold the session. */
const COMMAND_TIMEOUT_MS = 10 * 60_000;

export async function runTurn(
  live: Live,
  input: SendTurnInput,
  parsed: { providerID: string; modelID: string },
  onPreSubmissionFailure: () => void,
): Promise<void> {
  const command = input.command;
  const promptText = input.context
    ? `${input.text}\n\n${input.context}`
    : input.text;
  const parts = command
    ? []
    : toOpenCodePromptParts(promptText, input.attachments);
  if (!command && parts.length === 0) return;

  let resolveTurn: (() => void) | null = null;
  const turnPromise = new Promise<void>((resolve, reject) => {
    resolveTurn = resolve;
    live.turnDone = resolve;
    live.turnFailed = reject;
  });
  live.activeTurn = true;
  live.turnMetricsByMessageId.clear();
  live.awaitedInbox = { kind: "turn" };
  armTurnWatchdog(live, () => live.turnDone === resolveTurn);
  settlePendingTurn(live);
  const timer = command
    ? setTimeout(
        () => live.turnFailed?.(new Error("OpenCode command timed out")),
        COMMAND_TIMEOUT_MS,
      )
    : undefined;

  const admitPrompt = async () => {
    const fallbackParts = toOpenCodePromptParts(
      promptText,
      input.attachments,
    );
    if (fallbackParts.length === 0) return;
    const inboxID = await live.client.promptAsync({
      sessionID: live.openCodeSessionId,
      model: parsed,
      agent: openCodeAgentForTurn(input),
      variant: input.modelSettings?.variant,
      parts: fallbackParts,
      skills: (input.skillIds ?? []).map((id) => ({ id })),
      onPreSubmissionFailure,
    });
    input.onAccepted?.();
    admitAwaitedInbox(live, inboxID);
    settlePendingTurn(live);
  };

  try {
    if (command) {
      try {
        await live.client.runCommand({
          sessionID: live.openCodeSessionId,
          name: command.name,
          text: command.text,
          model: parsed,
          agent: openCodeAgentForTurn(input),
          variant: input.modelSettings?.variant,
          onPreSubmissionFailure,
        });
        input.onAccepted?.();
        admitAwaitedInbox(live, undefined);
        settlePendingTurn(live);
      } catch (error) {
        // An unknown or malformed slash command stays a normal prompt, which
        // is how it behaved before the command route existed.
        const status =
          error instanceof OpenCodeHttpError ? error.status : undefined;
        if (status !== 404 && status !== 400) throw error;
        if (timer !== undefined) clearTimeout(timer);
        await admitPrompt();
      }
    } else {
      const inboxID = await live.client.promptAsync({
        sessionID: live.openCodeSessionId,
        model: parsed,
        agent: openCodeAgentForTurn(input),
        variant: input.modelSettings?.variant,
        parts,
        skills: (input.skillIds ?? []).map((id) => ({ id })),
        onPreSubmissionFailure,
      });
      input.onAccepted?.();
      admitAwaitedInbox(live, inboxID);
      settlePendingTurn(live);
    }
    await turnPromise;
  } catch (error) {
    if (live.cancelled) return;
    live.onEvent({
      type: "session.error",
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    stopTurnWatchdog(live);
    // A turn that never admitted, or that failed through a timeout or the
    // stall watchdog, rejects its promise without a terminal event.
    clearActiveTurnIfCurrent(live, resolveTurn);
    live.awaitedInbox = null;
    live.turnDone = null;
    live.turnFailed = null;
  }
}

export async function runCompaction(
  live: Live,
  model: { providerID: string; modelID: string },
): Promise<void> {
  // The compaction only queues. Hold the turn chain until it actually
  // ends so the next prompt is not sent into a context being rewritten.
  const finished = new Promise<void>((resolve, reject) => {
    live.turnDone = resolve;
    live.turnFailed = reject;
  });
  // Rejections can land before the admission request returns.
  finished.catch(() => undefined);
  live.awaitedInbox = { kind: "compaction" };
  const timer = setTimeout(
    () => live.turnFailed?.(new Error("OpenCode compaction timed out")),
    COMPACTION_TIMEOUT_MS,
  );
  try {
    const inboxID = await live.client.summarizeSession(
      live.openCodeSessionId,
      model,
    );
    admitAwaitedInbox(live, inboxID);
    await finished;
  } finally {
    clearTimeout(timer);
    live.awaitedInbox = null;
    live.turnDone = null;
    live.turnFailed = null;
  }
}

export function openCodeAgentForTurn(input: {
  intent?: SendTurnInput["intent"];
  modelSettings?: Record<string, string>;
}): string | undefined {
  if (input.intent === "plan") return "plan";
  if (input.intent === "build") return "build";
  const configured = input.modelSettings?.agent?.trim();
  return configured && configured !== "plan" ? configured : "build";
}
