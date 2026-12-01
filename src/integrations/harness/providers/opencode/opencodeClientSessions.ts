/**
 * Session lifecycle and prompt admission for the OpenCode v2 API. Message
 * pagination lives here too because `getMessages` is the read half of a turn.
 */
import { OpenCodeHttp, OpenCodeHttpError, enc } from "./opencodeClientHttp";
import {
  normalizeSession,
  promptText,
  v2PromptBody,
} from "./opencodeClientPayloads";
import {
  asRecord,
  sameDirectory,
  stringField,
  toOpenCodeV2PermissionRules,
  type OpenCodePermissionRule,
} from "./opencodeProtocol";
import type {
  OpenCodeSession,
  PromptAdmissionInput,
} from "./opencodeClientTypes";
import type { OpenCodeTurnConfig } from "./opencodeClientTurns";

export class OpenCodeSessions {
  constructor(
    private readonly http: OpenCodeHttp,
    private readonly turns: OpenCodeTurnConfig,
  ) {}

  async getSession(sessionID: string): Promise<OpenCodeSession> {
    return normalizeSession(
      await this.http.request<OpenCodeSession>(
        "GET",
        this.http.path(`/session/${enc(sessionID)}`),
      ),
    );
  }

  /**
   * Session ids the running server reports as still executing. The map keys
   * of `GET /api/session/active`; an empty `{data:{}}` answers "none running".
   */
  async listActiveSessions(): Promise<string[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/session/active"),
    );
    const data = asRecord(response);
    return data ? Object.keys(data) : [];
  }

  async createSession(input: {
    title?: string;
    permission?: unknown;
  }): Promise<OpenCodeSession> {
    // The caller types this as unknown; a non-array must not reach the v2
    // permission translator as if it were a rule list.
    const permission = Array.isArray(input.permission)
      ? (input.permission as OpenCodePermissionRule[])
      : undefined;
    return normalizeSession(
      await this.http.request<OpenCodeSession>(
        "POST",
        this.http.path("/session"),
        {
          body: {
            ...(input.title ? { title: input.title } : {}),
            location: { directory: this.http.directory },
            ...(permission
              ? { permissions: toOpenCodeV2PermissionRules(permission) }
              : {}),
          },
        },
      ),
    );
  }

  async updateSession(
    sessionID: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    const normalizedBody = Array.isArray(body.permission)
      ? {
          ...body,
          permission: undefined,
          permissions: toOpenCodeV2PermissionRules(
            body.permission as OpenCodePermissionRule[],
          ),
        }
      : body;
    // 2.3.2 answers 204; there is no session document to normalize.
    await this.http.request<unknown>(
      "PATCH",
      this.http.path(`/session/${enc(sessionID)}`),
      {
        body: normalizedBody,
      },
    );
  }

  /**
   * Copy a session into `directory`. Forks stay in the source folder until
   * moved, so the move is confirmed before the fork is handed out; a fork that
   * cannot be moved is deleted rather than left behind in the wrong folder.
   */
  async forkSession(
    sessionID: string,
    directory: string,
  ): Promise<OpenCodeSession> {
    const forked = normalizeSession(
      await this.http.request<OpenCodeSession>(
        "POST",
        this.http.path(`/session/${enc(sessionID)}/fork`),
        { body: {} },
      ),
    );
    try {
      await this.http.request<unknown>(
        "POST",
        this.http.path(`/session/${enc(forked.id)}/move`),
        { body: { directory, delivery: "queue" } },
      );
      const moved = await this.getSession(forked.id);
      if (!moved.directory || !sameDirectory(moved.directory, directory)) {
        throw new Error(
          `OpenCode did not move the forked session to ${directory}`,
        );
      }
      return moved;
    } catch (error) {
      // The original failure is what the caller needs; cleanup is best-effort.
      await this.deleteSession(forked.id).catch(() => undefined);
      throw error;
    }
  }

  async abortSession(sessionID: string): Promise<void> {
    try {
      await this.http.request<unknown>(
        "POST",
        this.http.path(`/session/${enc(sessionID)}/interrupt`),
        { query: { resume: "false" } },
      );
    } catch (error) {
      // A 404 means the session is already gone; there is nothing to stop.
      if (isNotFound(error)) return;
      throw error;
    }
  }

  /** Drop a throwaway session. Interrupt only stops the run. */
  async deleteSession(sessionID: string): Promise<void> {
    try {
      await this.http.request<unknown>(
        "DELETE",
        this.http.path(`/session/${enc(sessionID)}`),
      );
    } catch (error) {
      // A 404 means the throwaway session is already gone.
      if (isNotFound(error)) return;
      throw error;
    }
  }

  /**
   * Delete a session the user asked for. Unlike {@link deleteSession}, failures
   * surface so the caller can offer a retry, and a 404 means it is already gone.
   */
  async purgeSession(sessionID: string): Promise<void> {
    try {
      await this.http.request<unknown>(
        "DELETE",
        this.http.path(`/session/${enc(sessionID)}`),
      );
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }
  }

  async revertSession(sessionID: string, messageID: string): Promise<void> {
    await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(sessionID)}/revert/stage`),
      { body: { messageID } },
    );
    await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(sessionID)}/revert/commit`),
    );
  }

  /**
   * Only admits the compaction and resolves to its inbox id; completion
   * arrives on the event stream.
   */
  async summarizeSession(
    sessionID: string,
    model: { providerID: string; modelID: string },
  ): Promise<string | undefined> {
    await this.turns.setModel(sessionID, model);
    const admitted = await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(sessionID)}/compact`),
      { body: { delivery: "queue" } },
    );
    return stringField(asRecord(admitted), "id");
  }

  /** Resolves to the v2 inbox id of the admitted prompt, when reported. */
  async promptAsync(
    input: PromptAdmissionInput & {
      delivery?: "queue" | "steer";
      /** The prompt was never sent: a v2 model or agent update failed first. */
      onPreSubmissionFailure?: () => void;
    },
  ): Promise<string | undefined> {
    try {
      await this.turns.configureTurn(input);
    } catch (error) {
      input.onPreSubmissionFailure?.();
      throw error;
    }
    const admitted = await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(input.sessionID)}/prompt`),
      {
        body: v2PromptBody(
          input.parts,
          input.delivery ?? "queue",
          input.skills,
        ),
      },
    );
    return stringField(asRecord(admitted), "id");
  }

  /**
   * Execute a native slash command. The command owns its arguments and runs
   * inside the session; completion arrives on the event stream like a turn.
   */
  async runCommand(input: {
    sessionID: string;
    name: string;
    text?: string;
    model: { providerID: string; modelID: string };
    agent?: string;
    variant?: string;
    onPreSubmissionFailure?: () => void;
  }): Promise<void> {
    try {
      await this.turns.configureTurn(input);
    } catch (error) {
      input.onPreSubmissionFailure?.();
      throw error;
    }
    await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(input.sessionID)}/command`),
      {
        body: {
          name: input.name,
          text: input.text ?? "",
        },
      },
    );
  }

  /**
   * One-shot generation through the stateless route. Unlike `prompt`, this
   * creates no provider session and leaves no SSE stream to clean up.
   */
  async generateText(input: {
    prompt: string;
    model?: { providerID: string; modelID: string; variant?: string };
    timeoutMs?: number;
  }): Promise<string> {
    const body: Record<string, unknown> = { prompt: input.prompt };
    if (input.model) {
      body.model = {
        providerID: input.model.providerID,
        id: input.model.modelID,
        ...(input.model.variant ? { variant: input.model.variant } : {}),
      };
    }
    const result = await this.http.request<{ text?: string }>(
      "POST",
      this.http.path("/experimental/generate/text"),
      { body, timeoutMs: input.timeoutMs },
    );
    return typeof result?.text === "string" ? result.text.trim() : "";
  }

  async prompt(
    input: PromptAdmissionInput & {
      timeoutMs?: number;
    },
  ): Promise<{ info?: Record<string, unknown>; parts?: unknown[] }> {
    await this.turns.configureTurn(input);
    const result = await this.http.request<{ text?: string } | undefined>(
      "POST",
      this.http.path(`/session/${enc(input.sessionID)}/generate`),
      {
        body: { prompt: promptText(input.parts) },
        timeoutMs: input.timeoutMs,
      },
    );
    return {
      info: {},
      parts: result?.text ? [{ type: "text", text: result.text }] : [],
    };
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof OpenCodeHttpError && error.status === 404;
}
