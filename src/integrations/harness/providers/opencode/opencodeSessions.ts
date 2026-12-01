import { TurnNotReadyError } from "../../core/types";
import { nativeModelId } from "./opencodeModels";
import type {
  CompactContextInput,
  RewindLastTurnInput,
  RewindLastTurnResult,
  SendTurnInput,
  SteerTurnInput,
} from "../../core/types";
import { harnessMessage } from "../../core/messages";
import type { OpenCodeMessage } from "./opencodeClient";
import {
  asRecord,
  parseOpenCodeModelSlug,
  stringField,
  toOpenCodePromptParts,
} from "./opencodeProtocol";
import {
  cancelledThreads,
  finishActiveTurn,
  liveByThread,
  unsubmittedTurns,
  type Live,
} from "./opencodeLive";
import {
  runCompaction,
  runTurn,
} from "./opencodeTurn";
import { ensureLive } from "./opencodeLiveSession";

export async function sendOpenCodeTurn(input: SendTurnInput): Promise<void> {
  if (cancelledThreads.delete(input.sessionId)) return;
  const model = parseOpenCodeModelSlug(nativeModelId(input.model));
  if (!model) {
    unsubmittedTurns.set(input.sessionId, Symbol());
    throw new Error(harnessMessage("harness.opencode.model_slug"));
  }
  const unsubmittedTurn = unsubmittedTurns.get(input.sessionId);
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    if (!cancelledThreads.delete(input.sessionId)) {
      unsubmittedTurns.set(input.sessionId, Symbol());
    }
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return;

  live.onEvent = input.onEvent;
  live.runtimeMode = input.runtimeMode;
  live.planning = input.intent === "plan";
  const acceptedInput: SendTurnInput = {
    ...input,
    onAccepted: () => {
      if (unsubmittedTurns.get(input.sessionId) === unsubmittedTurn) {
        unsubmittedTurns.delete(input.sessionId);
      }
      input.onAccepted?.();
    },
  };
  const markUnsubmitted = () =>
    unsubmittedTurns.set(input.sessionId, Symbol());
  live.turns = live.turns
    .catch(() => undefined)
    .then(async () => {
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await runTurn(live, acceptedInput, model, markUnsubmitted);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  await live.turns;
}

export async function compactOpenCodeContext(
  input: CompactContextInput,
): Promise<void> {
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return;

  const model = parseOpenCodeModelSlug(nativeModelId(input.model));
  if (!model) {
    throw new Error(harnessMessage("harness.opencode.model_slug"));
  }
  live.onEvent = input.onEvent;
  live.turns = live.turns
    .catch(() => undefined)
    .then(async () => {
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await runCompaction(live, model);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  await live.turns;
}

export async function rewindOpenCodeLastTurn(
  input: RewindLastTurnInput,
): Promise<RewindLastTurnResult> {
  if (unsubmittedTurns.has(input.sessionId)) {
    cancelledThreads.delete(input.sessionId);
    return { submitted: false };
  }
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return { submitted: false };

  live.onEvent = input.onEvent;
  await live.turns;
  if (live.activeTurn) {
    throw new Error(harnessMessage("harness.opencode.stop_before_edit"));
  }

  const messageID = await latestOpenCodeUserMessageId(live);
  if (messageID) {
    await live.client.revertSession(live.openCodeSessionId, messageID);
  }
  return { submitted: false };
}

async function latestOpenCodeUserMessageId(
  live: Live,
): Promise<string | undefined> {
  const messages = await live.client.getMessages(live.openCodeSessionId);
  if (messages.length === 0) return undefined;
  const candidates = messages.flatMap((message: OpenCodeMessage) => {
    const info = asRecord(message.info);
    if (stringField(info, "role") !== "user") return [];
    const id = stringField(info, "id");
    if (!id) return [];
    const created = asRecord(info?.time)?.created;
    return [
      {
        id,
        created:
          typeof created === "number" && Number.isFinite(created)
            ? created
            : undefined,
      },
    ];
  });
  const timestamped = candidates.filter(
    (candidate): candidate is { id: string; created: number } =>
      candidate.created !== undefined,
  );
  const latest =
    candidates.length > 0 && timestamped.length === candidates.length
      ? timestamped.reduce((current, candidate) =>
          candidate.created >= current.created ? candidate : current,
        )
      : candidates[candidates.length - 1];
  if (!latest) {
    throw new Error(harnessMessage("harness.opencode.no_last_message"));
  }
  return latest.id;
}

export async function steerOpenCodeTurn(input: SteerTurnInput): Promise<void> {
  const live = liveByThread.get(input.sessionId);
  if (!live?.activeTurn)
    throw new TurnNotReadyError(
      harnessMessage("harness.opencode.no_active_turn"),
    );

  const parsed = parseOpenCodeModelSlug(nativeModelId(input.model));
  if (!parsed) {
    throw new Error(harnessMessage("harness.opencode.model_slug"));
  }

  const parts = toOpenCodePromptParts(input.text, input.attachments);
  if (parts.length === 0) return;

  await live.client.promptAsync({
    sessionID: live.openCodeSessionId,
    model: parsed,
    agent: input.modelSettings?.agent,
    variant: input.modelSettings?.variant,
    parts,
    skills: (input.skillIds ?? []).map((id) => ({ id })),
    delivery: "steer",
  });
}

export async function cancelOpenCodeTurn(sessionId: string): Promise<void> {
  const live = liveByThread.get(sessionId);
  if (!live) {
    cancelledThreads.add(sessionId);
    return;
  }
  live.cancelled = true;
  live.muteUpdates = true;
  for (const [, pending] of live.approvals) pending.resolve("deny");
  live.approvals.clear();
  for (const [, pending] of live.questions)
    pending.resolve({ kind: "skipped" });
  live.questions.clear();
  try {
    await live.client.abortSession(live.openCodeSessionId);
  } catch (error) {
    // The local turn is stopping, but the server may still be running it.
    // Keep the stop action working and surface why the provider disagreed.
    live.onEvent({
      type: "session.error",
      message: `OpenCode could not stop the turn: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }
  finishActiveTurn(live, [
    { type: "message.completed" },
    { type: "reasoning.completed" },
  ]);
}
