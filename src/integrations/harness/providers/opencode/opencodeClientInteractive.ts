/**
 * Interactive state of an OpenCode stream: pending permissions and forms, the
 * v2 wire frames that create or settle them, and the replies posted back.
 */
import { OpenCodeHttp, enc } from "./opencodeClientHttp";
import {
  asRecord,
  rememberBounded,
  rememberBoundedSet,
  stringField,
} from "./opencodeProtocol";

type KnownForm = {
  sessionID: string;
  fields: Array<{
    key: string;
    type?: string;
    optionValues: Map<string, string>;
  }>;
};

export class OpenCodeInteractive {
  private readonly permissionSessions = new Map<string, string>();
  /** IDs the server confirmed settled while this client still had them. */
  private readonly settledPermissions = new Set<string>();
  private readonly settledForms = new Set<string>();
  private readonly forms = new Map<string, KnownForm>();

  constructor(private readonly http: OpenCodeHttp) {}

  get pendingPermissions(): Map<string, string> {
    return this.permissionSessions;
  }

  get pendingForms(): Map<string, KnownForm> {
    return this.forms;
  }

  async replyPermission(
    requestID: string,
    reply: "once" | "always" | "reject",
  ): Promise<void> {
    const sessionID = this.permissionSessions.get(requestID);
    // Another client may have answered between the UI click and this POST.
    // The server already settled the request, so replaying it would only
    // surface a spurious error and end the running turn. An id this client
    // never tracked is still a caller error.
    if (!sessionID) {
      if (this.settledPermissions.has(requestID)) return;
      throw new Error(`OpenCode permission ${requestID} has no owning session`);
    }
    await this.http.request<unknown>(
      "POST",
      this.http.path(
        `/session/${enc(sessionID)}/permission/${enc(requestID)}/reply`,
      ),
      { body: { decision: reply } },
    );
    this.permissionSessions.delete(requestID);
  }

  async replyQuestion(requestID: string, answers: string[][]): Promise<void> {
    const form = this.forms.get(requestID);
    // Settled by another client: treat the answer as a no-op, not a failure.
    if (!form) {
      if (this.settledForms.has(requestID)) return;
      throw new Error(`OpenCode form ${requestID} is not pending`);
    }
    const answer: Record<string, unknown> = {};
    form.fields.forEach((field, index) => {
      const values = answers[index] ?? [];
      const mapped = values.map(
        (value) => field.optionValues.get(value) ?? value,
      );
      if (field.type === "number" || field.type === "integer") {
        const text = (mapped[0] ?? "").trim();
        // Blank stays unanswered so the server enforces `required`; text
        // that is not a number goes through for the server to reject.
        if (!text) return;
        const number = Number(text);
        answer[field.key] = Number.isFinite(number) ? number : text;
        return;
      }
      answer[field.key] =
        field.type === "multiselect"
          ? mapped
          : field.type === "boolean"
            ? /^(yes|true)$/i.test((mapped[0] ?? "").trim())
            : mapped.length <= 1
              ? (mapped[0] ?? "")
              : mapped;
    });
    await this.http.request<unknown>(
      "POST",
      this.http.path(
        `/session/${enc(form.sessionID)}/form/${enc(requestID)}/reply`,
      ),
      { body: { answer } },
    );
    this.forms.delete(requestID);
  }

  async rejectQuestion(requestID: string): Promise<void> {
    const form = this.forms.get(requestID);
    if (!form) {
      if (this.settledForms.has(requestID)) return;
      throw new Error(`OpenCode form ${requestID} is not pending`);
    }
    await this.http.request<unknown>(
      "DELETE",
      this.http.path(`/session/${enc(form.sessionID)}/form/${enc(requestID)}`),
    );
    this.forms.delete(requestID);
  }

  /** Drop every local interaction; used when the real session shuts down. */
  clear(): void {
    this.permissionSessions.clear();
    this.settledPermissions.clear();
    this.forms.clear();
    this.settledForms.clear();
  }

  mapEvent(event: Record<string, unknown>): Record<string, unknown> | null {
    const type = stringField(event, "type");
    const properties = asRecord(event.properties) ?? {};
    if (type === "permission.asked") {
      const request = asRecord(properties.request) ?? properties;
      const id = stringField(request, "id");
      const sessionID = stringField(request, "sessionID");
      if (id && sessionID) {
        rememberPending(this.permissionSessions, id, sessionID);
      }
      const source = asRecord(request.source);
      const existingTool = asRecord(request.tool);
      return {
        ...event,
        properties: {
          ...request,
          permission:
            stringField(request, "permission") ??
            stringField(request, "action") ??
            "tool",
          patterns: Array.isArray(request.patterns)
            ? request.patterns
            : Array.isArray(request.resources)
              ? request.resources
              : [],
          tool:
            existingTool ??
            (source
              ? {
                  ...source,
                  callID: stringField(source, "id"),
                }
              : undefined),
        },
      };
    }
    if (type === "form.replied") {
      // Another client may answer the form first. Drop the local copy so a
      // stale reply is never posted back at a settled form.
      const id =
        stringField(properties, "id") ?? stringField(properties, "formID");
      if (id) {
        this.forms.delete(id);
        rememberSettled(this.settledForms, id);
      }
      return event;
    }
    if (type === "permission.replied") {
      const id =
        stringField(properties, "requestID") ?? stringField(properties, "id");
      if (id) {
        this.permissionSessions.delete(id);
        rememberSettled(this.settledPermissions, id);
      }
      return event;
    }
    if (type !== "form.created") return event;
    const form = asRecord(properties.form) ?? properties;
    const id = stringField(form, "id");
    const sessionID = stringField(form, "sessionID");
    // 2.1.4 labels a user question `metadata.kind: "question"`. Any other kind
    // is a form this app has no UI for, so it must not become a question. A
    // missing kind keeps the older behaviour and is treated as a question.
    const kind = stringField(asRecord(form.metadata), "kind");
    if (kind && kind !== "question") return null;
    const fields = Array.isArray(form.fields)
      ? form.fields.map(asRecord).filter((field) => field !== null)
      : [];
    if (!id || !sessionID) return null;
    const formFields = fields.map((field, index) => {
      const key = stringField(field, "key") ?? `field_${index}`;
      const optionValues = new Map<string, string>();
      for (const option of Array.isArray(field.options) ? field.options : []) {
        const rec = asRecord(option);
        const label = stringField(rec, "label");
        const value = stringField(rec, "value");
        if (label && value) optionValues.set(label, value);
      }
      return { key, type: stringField(field, "type"), optionValues };
    });
    rememberPending(this.forms, id, { sessionID, fields: formFields });
    return {
      ...event,
      type: "question.asked",
      properties: {
        id,
        sessionID,
        questions: fields.map((field, index) => {
          const fieldType = stringField(field, "type");
          const options = Array.isArray(field.options)
            ? field.options
                .map((option) => {
                  const rec = asRecord(option);
                  const label =
                    stringField(rec, "label") ??
                    stringField(rec, "value") ??
                    (typeof option === "string" ? option : undefined);
                  if (!label) return null;
                  const description = stringField(rec, "description");
                  return description ? { label, description } : { label };
                })
                .filter((option) => option !== null)
            : fieldType === "boolean"
              ? [{ label: "Yes" }, { label: "No" }]
              : [];
          return {
            id: formFields[index].key,
            header: stringField(field, "title"),
            question:
              stringField(field, "description") ??
              stringField(field, "prompt") ??
              stringField(field, "title") ??
              formFields[index].key,
            multiple: fieldType === "multiselect",
            custom:
              typeof field.custom === "boolean"
                ? field.custom
                : options.length === 0,
            options,
          };
        }),
      },
    };
  }
}

/** Bound the confirmation history so long sessions cannot grow it forever. */
function rememberSettled(set: Set<string>, id: string): void {
  rememberBoundedSet(set, id, 512);
}

function rememberPending<K, V>(map: Map<K, V>, key: K, value: V): void {
  rememberBounded(map, key, value, 256);
}
