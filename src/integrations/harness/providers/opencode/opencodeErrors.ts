import { execChild } from "../../core/child";
import {
  OpenCodeHttpError,
  type OpenCodeClient,
  type OpenCodeMessage,
} from "./opencodeClient";
import {
  asRecord,
  assertSupportedOpenCodeVersion,
  parseOpenCodeVersion,
  sessionErrorMessage,
  stringField,
} from "./opencodeProtocol";

export function isHttpNotFound(error: unknown): boolean {
  return error instanceof OpenCodeHttpError && error.status === 404;
}

/** v2 refuses to fork a session without history; nothing is lost by starting fresh. */
export function isEmptySessionFork(error: unknown): boolean {
  return (
    error instanceof OpenCodeHttpError &&
    error.status === 400 &&
    stringField(asRecord(error.body), "kind") === "empty_session"
  );
}

/**
 * A rejected native file remains in OpenCode's durable history and can make
 * every later prompt fail while converting that history for the provider.
 * Revert the original attachment turn before resuming; OpenCode removes the
 * reverted tail when the next prompt starts.
 */
/**
 * The user message that introduced the attachment an assistant rejected.
 * 2.1.4 links it with `parentID`; 2.3.2 typed messages do not carry that
 * field, so the latest user message before the failed assistant is used.
 */
export function unsupportedFileTurnToRevert(
  messages: OpenCodeMessage[],
): string | undefined {
  if (!Array.isArray(messages)) return undefined;
  const byId = new Map<string, OpenCodeMessage>();
  for (const message of messages) {
    const id = stringField(asRecord(message.info), "id");
    if (id) byId.set(id, message);
  }
  const failures: Array<{ messageID: string; created: number }> = [];
  let lastUserID: string | undefined;
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const info = asRecord(message.info);
    const role = stringField(info, "role");
    const id = stringField(info, "id");
    if (role === "user") {
      lastUserID = id;
      continue;
    }
    if (role !== "assistant") continue;
    const mime = unsupportedFileMediaType(info?.error);
    if (!mime) continue;
    const parentID = stringField(info, "parentID") ?? lastUserID;
    if (!parentID) continue;
    const parent = byId.get(parentID);
    const hasRejectedFile = (parent?.parts ?? []).some((part) => {
      const record = asRecord(part);
      return (
        stringField(record, "type") === "file" &&
        stringField(record, "mime")?.toLowerCase() === mime
      );
    });
    if (!hasRejectedFile) continue;
    const time = asRecord(info?.time)?.created;
    if (typeof time !== "number") continue;
    failures.push({ messageID: parentID, created: time });
  }
  const first = failures
    .filter(({ created }) =>
      messages.every((message) => {
        const info = asRecord(message.info);
        if (stringField(info, "role") !== "assistant" || info?.error) {
          return true;
        }
        const time = asRecord(info?.time)?.created;
        return typeof time !== "number" || time <= created;
      }),
    )
    .sort((left, right) => left.created - right.created)[0];
  return first?.messageID;
}

export async function repairUnsupportedFileTurn(
  client: OpenCodeClient,
  sessionID: string,
): Promise<void> {
  const messages = await client.getMessages(sessionID);
  const messageID = unsupportedFileTurnToRevert(messages);
  if (messageID) await client.revertSession(sessionID, messageID);
}

function unsupportedFileMediaType(error: unknown): string | undefined {
  const message = sessionErrorMessage(error);
  if (!/functionality not supported/i.test(message)) return undefined;
  return message
    .match(/file part media type\s+([^\s'"`]+)/i)?.[1]
    ?.toLowerCase();
}

export async function assertOpenCodeVersion(
  path: string,
  cwd: string,
): Promise<void> {
  const output = await execChild(path, ["--version"], cwd, "opencode").catch(
    () => "",
  );
  assertSupportedOpenCodeVersion(parseOpenCodeVersion(output));
}
