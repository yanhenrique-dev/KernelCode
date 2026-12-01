/**
 * State reconciliation after a dropped event stream reopens: pending forms and
 * permissions, the transcript of the current turn, and a terminal event the
 * server emitted while no stream was attached.
 */
import { harnessMessage } from "../../core/messages";
import { OpenCodeHttp, enc } from "./opencodeClientHttp";
import { withSession } from "./opencodeClientPayloads";
import { listFromResponse } from "./opencodeClientParsers";
import { asRecord, stringField } from "./opencodeProtocol";
import { OpenCodeSessions } from "./opencodeClientSessions";
import type { OpenCodeMessages } from "./opencodeClientMessages";
import type { OpenCodeInteractive } from "./opencodeClientInteractive";
import type { OpenCodeResyncOptions } from "./opencodeClientTypes";

export class OpenCodeResync {
  constructor(
    private readonly http: OpenCodeHttp,
    private readonly sessions: OpenCodeSessions,
    private readonly messages: OpenCodeMessages,
    private readonly interactive: OpenCodeInteractive,
  ) {}

  async afterReconnect(
    options: OpenCodeResyncOptions,
    emitWire: (event: Record<string, unknown>) => void,
    emitLocal: (event: Record<string, unknown>) => void,
  ): Promise<void> {
    const owns = (sessionID: string) =>
      options.ownsSession(sessionID).catch(() => false);
    const pending = await this.listPendingInteractions(options.sessionID, owns);

    // A prompt missing from a list that answered was settled by another
    // client while the stream was down; close the local copy so the turn can
    // continue instead of waiting on an answer that no longer exists.
    const formIDs = new Set(
      pending.forms
        .map((form) => stringField(form, "id"))
        .filter((id): id is string => Boolean(id)),
    );
    for (const [id, known] of [...this.interactive.pendingForms]) {
      if (formIDs.has(id) || !(await owns(known.sessionID))) continue;
      const covered =
        known.sessionID === options.sessionID
          ? pending.scopedFormsLoaded || pending.globalFormsLoaded
          : pending.globalFormsLoaded;
      if (!covered) continue;
      emitWire({
        type: "form.replied",
        properties: { id, sessionID: known.sessionID },
      });
    }

    const permissionIDs = new Set(
      pending.permissions
        .map((request) => stringField(request, "id"))
        .filter((id): id is string => Boolean(id)),
    );
    for (const [id, owner] of [...this.interactive.pendingPermissions]) {
      if (permissionIDs.has(id) || !(await owns(owner))) continue;
      const covered =
        owner === options.sessionID
          ? pending.scopedPermissionsLoaded || pending.globalPermissionsLoaded
          : pending.globalPermissionsLoaded;
      if (!covered) continue;
      emitWire({
        type: "permission.replied",
        properties: { requestID: id, sessionID: owner },
      });
    }

    // Re-emitting a pending prompt is safe: the provider deduplicates by id.
    for (const form of pending.forms) {
      emitWire({ type: "form.created", properties: { form } });
    }
    for (const request of pending.permissions) {
      emitWire({ type: "permission.asked", properties: { request } });
    }

    const currentTurn = await this.messages.currentTurnMessages(
      options.sessionID,
    );
    if (currentTurn.length > 0) {
      emitLocal({
        type: "session.snapshot",
        properties: { sessionID: options.sessionID, messages: currentTurn },
      });
    }

    // A pending interaction means the execution is not over, even if the
    // server reports it idle; closing the turn would orphan the prompt.
    if (pending.forms.length > 0 || pending.permissions.length > 0) return;
    if (!options.turnPending()) return;
    if (
      !currentTurn.some(
        (message) =>
          stringField(asRecord(message.info), "role") === "assistant",
      )
    ) {
      // A prompt admitted but not started also looks idle. Closing it here
      // would drop the rest of that turn, so wait for the stream instead.
      return;
    }
    const active = await this.sessions
      .listActiveSessions()
      .catch(() => undefined);
    if (!active || active.includes(options.sessionID)) return;
    // A resynced terminal needs the matching delivery frame to settle the
    // awaited inbox; the reconnect can drop the one the server sent earlier.
    const awaitedID = options.awaitedInboxID?.();
    const emitTerminal = (event: Record<string, unknown>) => {
      if (awaitedID) {
        emitWire({
          type: "session.inbox.delivered",
          properties: { inboxID: awaitedID, sessionID: options.sessionID },
        });
      }
      emitWire(event);
    };
    const outcome = stringField(
      asRecord(
        await this.sessions
          .getSession(options.sessionID)
          .catch(() => undefined),
      ),
      "outcome",
    );
    if (outcome === "interrupted") {
      emitTerminal({
        type: "session.execution.interrupted",
        properties: { sessionID: options.sessionID },
      });
      return;
    }
    if (outcome === "failed") {
      emitTerminal({
        type: "session.execution.failed",
        properties: {
          sessionID: options.sessionID,
          error: {
            type: "provider.internal",
            message: harnessMessage("harness.opencode.stream_gap_failed"),
          },
        },
      });
      return;
    }
    emitTerminal({
      type: "session.execution.succeeded",
      properties: { sessionID: options.sessionID },
    });
  }

  /**
   * Pending interactions for the bound session and its descendants. The
   * session-scoped lists are the primary source; the global lists are the
   * fallback and also cover children. A failed read returns `undefined`
   * instead of an empty list, so absence never settles a live prompt.
   */
  private async listPendingInteractions(
    sessionID: string,
    ownsSession: (sessionID: string) => Promise<boolean>,
  ): Promise<{
    forms: Record<string, unknown>[];
    permissions: Record<string, unknown>[];
    scopedFormsLoaded: boolean;
    globalFormsLoaded: boolean;
    scopedPermissionsLoaded: boolean;
    globalPermissionsLoaded: boolean;
  }> {
    const [scopedForms, globalForms, scopedPermissions, globalPermissions] =
      await Promise.all([
        this.tryList(`/session/${enc(sessionID)}/form`),
        this.tryList("/form"),
        this.tryList(`/session/${enc(sessionID)}/permission`),
        this.tryList("/permission/request"),
      ]);
    const forms = await this.ownedUnique(
      [
        ...(scopedForms ?? []).map((item) =>
          withSession(asRecord(item.form) ?? item, sessionID),
        ),
        ...(globalForms ?? []).map((item) => asRecord(item.form) ?? item),
      ].filter((form) => {
        const status = stringField(asRecord(form.state), "status");
        return !status || status === "pending";
      }),
      ownsSession,
    );
    const permissions = await this.ownedUnique(
      [
        ...(scopedPermissions ?? []).map((item) =>
          withSession(asRecord(item.request) ?? item, sessionID),
        ),
        ...(globalPermissions ?? []).map(
          (item) => asRecord(item.request) ?? item,
        ),
      ],
      ownsSession,
    );
    return {
      forms,
      permissions,
      scopedFormsLoaded: scopedForms !== undefined,
      globalFormsLoaded: globalForms !== undefined,
      scopedPermissionsLoaded: scopedPermissions !== undefined,
      globalPermissionsLoaded: globalPermissions !== undefined,
    };
  }

  private async ownedUnique(
    items: Record<string, unknown>[],
    ownsSession: (sessionID: string) => Promise<boolean>,
  ): Promise<Record<string, unknown>[]> {
    const seen = new Set<string>();
    const owned: Record<string, unknown>[] = [];
    for (const item of items) {
      const id = stringField(item, "id");
      if (!id || seen.has(id)) continue;
      const owner = stringField(item, "sessionID");
      if (!owner || !(await ownsSession(owner))) continue;
      seen.add(id);
      owned.push(item);
    }
    return owned;
  }

  /** A list route, or `undefined` when the server does not answer it. */
  private async tryList(
    path: string,
  ): Promise<Record<string, unknown>[] | undefined> {
    try {
      const response = await this.http.request<unknown>(
        "GET",
        this.http.path(path),
      );
      return listFromResponse(response)
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => item !== null);
    } catch {
      return undefined;
    }
  }
}
