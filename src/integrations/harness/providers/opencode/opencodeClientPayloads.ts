/**
 * Wire-to-domain conversion for OpenCode payloads: prompt bodies sent to the
 * server and the session/message shapes read back from it.
 */
import { openCodeV2ContentText } from "./opencodeV2Events";
import { asRecord, stringField } from "./opencodeProtocol";
import type {
  OpenCodeMessage,
  OpenCodePromptPart,
  OpenCodeSession,
  OpenCodeSkillAttachment,
} from "./opencodeClientTypes";

/** Session-scoped lists may omit the owner; the route already proves it. */
export function withSession(
  item: Record<string, unknown>,
  sessionID: string,
): Record<string, unknown> {
  return stringField(item, "sessionID") ? item : { ...item, sessionID };
}

export function promptText(parts: OpenCodePromptPart[]): string {
  return parts
    .filter(
      (part): part is Extract<OpenCodePromptPart, { type: "text" }> =>
        part.type === "text",
    )
    .map((part) => part.text)
    .join("\n\n");
}

export function v2PromptBody(
  parts: OpenCodePromptPart[],
  delivery: "queue" | "steer",
  skills?: OpenCodeSkillAttachment[],
): Record<string, unknown> {
  return {
    text: promptText(parts),
    files: parts
      .filter(
        (part): part is Extract<OpenCodePromptPart, { type: "file" }> =>
          part.type === "file",
      )
      .map((part) => ({ uri: part.url, name: part.filename })),
    // v2 loads skill bodies server-side from the attached ids.
    ...(skills && skills.length > 0 ? { skills } : {}),
    delivery,
  };
}

/** v2 reports a session's folder as `location.directory`. */
export function normalizeSession(session: OpenCodeSession): OpenCodeSession {
  const rec = asRecord(session);
  if (!rec) return session;
  const directory =
    stringField(rec, "directory") ??
    stringField(asRecord(rec.location), "directory");
  return directory ? { ...session, directory } : session;
}

export function normalizeV2Message(value: unknown): OpenCodeMessage {
  const rec = asRecord(value);
  if (!rec) return {};
  const info = asRecord(rec.info);
  if (info) {
    // A typed v2 message already has the shape the provider consumes; copy
    // only the declared fields instead of trusting every server property.
    return { info, ...(Array.isArray(rec.parts) ? { parts: rec.parts } : {}) };
  }
  const type = stringField(rec, "type");
  const role =
    type === "user" ? "user" : type === "assistant" ? "assistant" : undefined;
  const files = Array.isArray(rec.files)
    ? rec.files.map((file) => {
        const item = asRecord(file);
        return {
          type: "file",
          mime: stringField(item, "mime"),
          filename: stringField(item, "name"),
          url: stringField(item, "uri"),
        };
      })
    : [];
  const content = Array.isArray(rec.content)
    ? rec.content.map((part, index) => {
        const item = asRecord(part) ?? {};
        const partType = stringField(item, "type");
        const id =
          stringField(item, "id") ?? `${stringField(rec, "id")}:${index}`;
        const state = asRecord(item.state);
        return {
          ...item,
          id,
          messageID: stringField(rec, "id"),
          ...(partType === "tool"
            ? {
                tool: stringField(item, "name"),
                callID: id,
                ...(state
                  ? {
                      state: {
                        ...state,
                        output:
                          state.output ?? openCodeV2ContentText(state.content),
                      },
                    }
                  : {}),
              }
            : {}),
        };
      })
    : [];
  return {
    info: { ...rec, ...(role ? { role } : {}) },
    parts: [
      ...(typeof rec.text === "string"
        ? [{ type: "text", text: rec.text }]
        : []),
      ...content,
      ...files,
    ],
  };
}
