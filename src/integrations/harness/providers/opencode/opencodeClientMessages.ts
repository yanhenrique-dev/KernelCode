/**
 * Reading message history from the OpenCode v2 timeline, including the cursor
 * walk and the "current turn" slice used to reconcile a reconnect.
 */
import { logDebug } from "../../../../shared/lib/log";
import { OpenCodeHttp, enc } from "./opencodeClientHttp";
import { normalizeV2Message } from "./opencodeClientPayloads";
import { asRecord, stringField } from "./opencodeProtocol";
import type { OpenCodeMessage } from "./opencodeClientTypes";

/** Largest page the message route accepts. */
export const MESSAGE_PAGE_SIZE = 200;

/** Bound a cursor walk so a broken server cannot loop forever. */
const MESSAGE_MAX_PAGES = 100;

export class OpenCodeMessages {
  constructor(private readonly http: OpenCodeHttp) {}

  /**
   * The session timeline, oldest first by default. v2 paginates this route with
   * a cursor and returns the newest page when `order` is omitted. Reading only
   * the first page in server order looked like the whole transcript and rebuilt
   * old turns after a reconnect; the order and every page are requested here.
   *
   * `order: "desc"` and `maxMessages` are for tail readers such as the current
   * turn and shell history. They stop after the requested number of messages
   * instead of walking the whole session on every poll.
   */
  async getMessages(
    sessionID: string,
    options: { order?: "asc" | "desc"; maxMessages?: number } = {},
  ): Promise<OpenCodeMessage[]> {
    const order = options.order ?? "asc";
    const maxMessages = options.maxMessages;
    if (maxMessages !== undefined && maxMessages <= 0) return [];
    const messages: unknown[] = [];
    let legacy: unknown[] | undefined;
    const seenCursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < MESSAGE_MAX_PAGES; page += 1) {
      const remaining =
        maxMessages === undefined
          ? MESSAGE_PAGE_SIZE
          : Math.max(0, maxMessages - messages.length);
      if (remaining === 0) break;
      const query: Record<string, string> = {
        limit: String(Math.min(MESSAGE_PAGE_SIZE, remaining)),
      };
      // A cursor already carries the order; sending both is rejected by v2.
      if (cursor) query.cursor = cursor;
      else query.order = order;
      const response = await this.http.requestJson(
        "GET",
        this.http.path(`/session/${enc(sessionID)}/message`),
        { query },
      );
      // 2.1.x answered with the bare array; v2 wraps it with the cursor.
      if (Array.isArray(response)) {
        legacy = response;
        break;
      }
      const record = asRecord(response);
      const data = Array.isArray(record?.data) ? record.data : [];
      const next = stringField(asRecord(record?.cursor), "next");
      // A repeated cursor means the server did not advance; dropping the page
      // avoids duplicating it in a resync snapshot.
      if (next && seenCursors.has(next)) break;
      messages.push(...data.slice(0, remaining));
      if (maxMessages !== undefined && messages.length >= maxMessages) break;
      if (!next || data.length === 0) break;
      seenCursors.add(next);
      cursor = next;
      if (page === MESSAGE_MAX_PAGES - 1) {
        logDebug("opencode message timeline truncated", {
          sessionID,
          pages: MESSAGE_MAX_PAGES,
        });
        break;
      }
    }
    if (legacy) {
      const ordered = order === "desc" ? [...legacy].reverse() : legacy;
      const selected =
        maxMessages === undefined ? ordered : ordered.slice(0, maxMessages);
      return selected.map(normalizeV2Message);
    }
    return messages.slice(0, maxMessages).map(normalizeV2Message);
  }

  /**
   * Messages after the last user message, normalized to the part ids the live
   * translator uses so replaying a text or reasoning part emits only the
   * suffix the stream missed.
   */
  async currentTurnMessages(sessionID: string): Promise<OpenCodeMessage[]> {
    // The current turn is at the tail. Fetch one newest-first page instead of
    // walking the whole session on every reconnect; a turn longer than a page
    // still falls back to the full history below.
    const recent = (
      await this.getMessages(sessionID, {
        order: "desc",
        maxMessages: MESSAGE_PAGE_SIZE,
      }).catch(() => [])
    ).reverse();
    let messages = recent;
    const lastUser = (list: OpenCodeMessage[]) => {
      for (let index = list.length - 1; index >= 0; index -= 1) {
        if (stringField(asRecord(list[index]?.info), "role") === "user") {
          return index;
        }
      }
      return -1;
    };
    let boundary = lastUser(messages);
    if (boundary < 0 && messages.length >= MESSAGE_PAGE_SIZE) {
      messages = await this.getMessages(sessionID).catch(() => []);
      boundary = lastUser(messages);
    }
    if (boundary < 0) return [];
    return messages.slice(boundary + 1).map((message) => {
      const messageID = stringField(asRecord(message.info), "id");
      if (!messageID) return message;
      const ordinals = new Map<string, number>();
      const parts = (message.parts ?? []).map((part) => {
        const record = asRecord(part);
        const type = stringField(record, "type");
        if (!record || (type !== "text" && type !== "reasoning")) return part;
        const ordinal = ordinals.get(type) ?? 0;
        ordinals.set(type, ordinal + 1);
        return { ...record, id: `${messageID}:${type}:${ordinal}`, messageID };
      });
      return { ...message, parts };
    });
  }
}
