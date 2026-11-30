import {
  matchModel,
  modelsFor,
  nativeModelId,
  preferredModelId,
  resolveModel,
} from "../../../../features/sessions/model/models";
import type { TurnIntent } from "../../../../features/sessions/model/session";
import {
  execChild,
  killChild,
  resolveOpenCodeBinary,
  unwatchChild,
} from "../../core/child";
import { OpenCodeClient } from "./opencodeClient";
import { abortTextPromptRace } from "../../core/abortTextPrompt";
import type { HarnessEvent } from "../../core/types";
import {
  TEXT_EVENT_TYPES,
  openCodeV2PartID,
  textPartType,
} from "./opencodeV2Events";
import {
  appendOpenCodeAssistantTextDelta,
  asRecord,
  assertSupportedOpenCodeVersion,
  eventSessionId,
  KNOWN_HIDDEN_AGENTS,
  mergeOpenCodeAssistantText,
  parseOpenCodeModelSlug,
  parseOpenCodeVersion,
  stringField,
  textDeltaEvent,
  type OpenCodePart,
} from "./opencodeProtocol";
import { resolveOpenCodeV2Service } from "./opencodeService";
import { harnessMessage } from "../../core/messages";

const TEXT_CHILD_ID = "kernelcode-opencode-text";
const REQUEST_TIMEOUT_MS = 45_000;

type LiveText = {
  client: OpenCodeClient;
  sessionId: string;
  cwd: string;
  model: { providerID: string; modelID: string };
  modelSettingsKey: string;
  modelSettings?: Record<string, string>;
  messageRoleById: Map<string, "assistant" | "user" | "hidden">;
  partById: Map<string, OpenCodePart>;
  emittedTextByPartId: Map<string, string>;
  /** Part ids whose `.ended` frame arrived; late deltas are dropped. */
  endedPartIds: Set<string>;
  onEvent?: (event: HarnessEvent) => void;
};

let live: LiveText | null = null;
let turns: Promise<void> = Promise.resolve();
let serverUrl = "";

export async function stopOpenCodeTextPrompt(): Promise<void> {
  await dropLive();
}

export function warmupOpenCodeText(cwd: string): Promise<void> {
  if (!cwd || cwd === "~") return Promise.resolve();
  const run = turns
    .catch(() => undefined)
    .then(async () => {
      await ensureLive(cwd);
    });
  turns = run.then(
    () => undefined,
    () => undefined,
  );
  return run.catch(() => undefined);
}

export async function runOpenCodeTextPrompt(input: {
  cwd: string;
  model?: string;
  modelSettings?: Record<string, string>;
  intent?: TurnIntent;
  prompt: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onEvent?: (event: HarnessEvent) => void;
}): Promise<string> {
  const run = turns.catch(() => undefined).then(() => promptOnLive(input));
  turns = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/**
 * One-shot title/commit/PR/branch generation through the stateless route.
 * No provider session, no SSE stream and no cleanup to lose on abort.
 */
export async function generateOpenCodeText(input: {
  cwd: string;
  model?: string;
  modelSettings?: Record<string, string>;
  prompt: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { path } = await resolveOpenCodeBinary();
  const versionOut = await execChild(
    path,
    ["--version"],
    input.cwd,
    "opencode",
  ).catch(() => "");
  assertSupportedOpenCodeVersion(parseOpenCodeVersion(versionOut));
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  const model = pickTextModel(input.model);
  const abort = abortTextPromptRace(input.signal, () => undefined);
  try {
    const text = await Promise.race([
      client.generateText({
        prompt: input.prompt,
        model: { ...model, variant: input.modelSettings?.variant },
        timeoutMs: input.timeoutMs ?? REQUEST_TIMEOUT_MS,
      }),
      ...(abort.promise ? [abort.promise] : []),
    ]);
    if (!text) throw new Error(harnessMessage("harness.opencode.empty_output"));
    return text;
  } finally {
    abort.detach();
  }
}

async function promptOnLive(input: {
  cwd: string;
  model?: string;
  modelSettings?: Record<string, string>;
  intent?: TurnIntent;
  prompt: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onEvent?: (event: HarnessEvent) => void;
}): Promise<string> {
  input.signal?.throwIfAborted();
  const session = await ensureLive(input.cwd, input.model, input.modelSettings);
  input.signal?.throwIfAborted();
  session.onEvent = input.onEvent;
  const abort = abortTextPromptRace(input.signal, () =>
    session.client.abortSession(session.sessionId).catch(() => undefined),
  );
  try {
    const result = await Promise.race([
      session.client.prompt({
        sessionID: session.sessionId,
        model: session.model,
        agent: openCodeTextAgent(input.intent, session.modelSettings),
        variant: session.modelSettings?.variant,
        parts: [{ type: "text", text: input.prompt }],
        timeoutMs: input.timeoutMs ?? REQUEST_TIMEOUT_MS,
      }),
      ...(abort.promise ? [abort.promise] : []),
    ]);
    const error = result.info?.error;
    if (error) {
      throw new Error(
        typeof error === "object" && error && "message" in error
          ? String(error.message)
          : "OpenCode text generation failed",
      );
    }
    const text = getOpenCodeTextResponse(result.parts);
    if (!text) throw new Error(harnessMessage("harness.opencode.empty_output"));
    return text;
  } finally {
    abort.detach();
    session.onEvent = undefined;
    await dropLive();
  }
}

async function ensureLive(
  cwd: string,
  requestedModel?: string,
  modelSettings?: Record<string, string>,
): Promise<LiveText> {
  const model = pickTextModel(requestedModel);
  const settingsKey = modelSettingsKey(modelSettings);
  if (
    live &&
    live.cwd === cwd &&
    sameModel(live.model, model) &&
    live.modelSettingsKey === settingsKey
  )
    return live;
  if (live) await dropLive();
  return startLive(cwd, model, modelSettings);
}

async function startLive(
  cwd: string,
  model: { providerID: string; modelID: string },
  modelSettings?: Record<string, string>,
): Promise<LiveText> {
  const { path } = await resolveOpenCodeBinary();
  const versionOut = await execChild(
    path,
    ["--version"],
    cwd,
    "opencode",
  ).catch(() => "");
  assertSupportedOpenCodeVersion(parseOpenCodeVersion(versionOut));

  const service = await resolveOpenCodeV2Service(path, cwd);
  serverUrl = service?.url ?? "";

  try {
    const client = new OpenCodeClient(serverUrl, cwd);
    const created = await client.createSession({
      permission: [{ permission: "*", pattern: "*", action: "deny" }],
    });
    const session: LiveText = {
      client,
      sessionId: created.id,
      cwd,
      model,
      modelSettingsKey: modelSettingsKey(modelSettings),
      modelSettings,
      messageRoleById: new Map(),
      partById: new Map(),
      emittedTextByPartId: new Map(),
      endedPartIds: new Set(),
      onEvent: undefined,
    };
    live = session;
    await client.subscribeEvents(
      TEXT_CHILD_ID,
      (event) => handleTextEvent(session, event),
      () => undefined,
    );
    return session;
  } catch (error) {
    await dropLive();
    throw error;
  }
}

function handleTextEvent(
  session: LiveText,
  event: Record<string, unknown>,
): void {
  const sessionId = eventSessionId(event);
  if (sessionId && sessionId !== session.sessionId) return;
  const type = typeof event.type === "string" ? event.type : "";
  const properties = asRecord(event.properties) ?? {};
  if (
    type === "session.step.started" ||
    type === "session.step.ended" ||
    type === "session.step.failed"
  ) {
    const id = stringField(properties, "assistantMessageID");
    if (!id) return;
    const agent = stringField(properties, "agent");
    session.messageRoleById.set(
      id,
      agent && KNOWN_HIDDEN_AGENTS.has(agent) ? "hidden" : "assistant",
    );
    return;
  }
  if (!TEXT_EVENT_TYPES.has(type)) return;
  const messageID = stringField(properties, "assistantMessageID");
  if (!messageID) return;
  const partType = textPartType(type);
  const ordinal =
    typeof properties.ordinal === "number" && Number.isFinite(properties.ordinal)
      ? properties.ordinal
      : 0;
  const id = openCodeV2PartID(messageID, partType, ordinal);
  const isDelta = type.endsWith(".delta");
  if (isDelta && session.endedPartIds.has(id)) return;
  const piece = isDelta
    ? typeof properties.delta === "string"
      ? properties.delta
      : ""
    : type.endsWith(".ended") && typeof properties.text === "string"
      ? properties.text
      : undefined;
  if (piece === undefined) return;
  if (isDelta && piece.length === 0) return;
  const role = session.messageRoleById.get(messageID) ?? "assistant";
  const previous = session.emittedTextByPartId.get(id) ?? "";
  let fullText: string;
  let deltaToEmit: string;
  if (isDelta) {
    const merged = appendOpenCodeAssistantTextDelta(previous, piece);
    fullText = merged.nextText;
    deltaToEmit = merged.deltaToEmit;
  } else {
    const merged = mergeOpenCodeAssistantText(previous, piece);
    fullText = merged.latestText;
    deltaToEmit = merged.deltaToEmit;
    session.endedPartIds.add(id);
  }
  session.emittedTextByPartId.set(id, fullText);
  const part: OpenCodePart = { id, type: partType, messageID, text: fullText };
  session.partById.set(id, part);
  if (role !== "assistant") return;
  const mapped = textDeltaEvent(part, deltaToEmit);
  if (mapped) session.onEvent?.(mapped);
}

async function dropLive(): Promise<void> {
  const current = live;
  live = null;
  if (current) {
    await current.client.abortSession(current.sessionId).catch(() => undefined);
    await current.client.deleteSession(current.sessionId).catch(() => undefined);
    await current.client.closeEvents(TEXT_CHILD_ID);
  }
  unwatchChild(TEXT_CHILD_ID);
  await killChild(TEXT_CHILD_ID).catch(() => undefined);
}

function pickTextModel(requested?: string): {
  providerID: string;
  modelID: string;
} {
  const selected = requested?.trim();
  if (selected) {
    // A catalog match is repaired the same way the chat resolves it.
    const matched = matchModel("opencode", selected);
    const parsedMatch = matched
      ? parseOpenCodeModelSlug(nativeModelId(matched))
      : null;
    if (parsedMatch) return parsedMatch;
    // An id that already carries a provider prefix but is not in the catalog
    // goes to the server as-is; the server has the last word on it.
    const rawSlug = selected.startsWith("opencode:")
      ? selected.slice("opencode:".length)
      : selected;
    const parsedRaw = parseOpenCodeModelSlug(rawSlug);
    if (parsedRaw) return parsedRaw;
  }
  // No usable request: the live default, then the first catalog entry.
  const fallback = resolveModel("opencode", preferredModelId("opencode"));
  const parsedFallback = parseOpenCodeModelSlug(nativeModelId(fallback));
  if (parsedFallback) return parsedFallback;
  for (const model of modelsFor("opencode")) {
    const candidate = parseOpenCodeModelSlug(model.nativeId ?? model.id);
    if (candidate) return candidate;
  }
  // Never fabricate `opencode/glm-5`; without a launchable id the caller must
  // wait for the catalog or pick a model instead of failing at the server.
  throw new Error(harnessMessage("harness.opencode.model_slug"));
}

function sameModel(
  left: { providerID: string; modelID: string },
  right: { providerID: string; modelID: string },
): boolean {
  return left.providerID === right.providerID && left.modelID === right.modelID;
}

function modelSettingsKey(settings?: Record<string, string>): string {
  return JSON.stringify({
    agent: settings?.agent,
    variant: settings?.variant,
  });
}

function openCodeTextAgent(
  intent: TurnIntent | undefined,
  settings?: Record<string, string>,
): string | undefined {
  if (intent === "plan") return "plan";
  if (intent === "build") return "build";
  const configured = settings?.agent?.trim();
  return configured || "build";
}

export function getOpenCodeTextResponse(parts: unknown[] | undefined): string {
  return (parts ?? [])
    .flatMap((part) => {
      if (!part || typeof part !== "object") return [];
      if (!("type" in part) || part.type !== "text") return [];
      if (!("text" in part) || typeof part.text !== "string") return [];
      return [part.text];
    })
    .join("")
    .trim();
}

