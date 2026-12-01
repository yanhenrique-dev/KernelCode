/**
 * Facade for the OpenCode v2 client. The behaviour lives in cohesive modules:
 * HTTP transport, payload conversion, session/turn commands, catalog reads,
 * interactive state, event streaming and reconnect resync. This class keeps
 * the public surface stable for the provider and composes those modules.
 */
import type { SseEndContext } from "../../core/child";
import type { SavedPermission } from "../../core/types";
import { OpenCodeHttp } from "./opencodeClientHttp";
import { OpenCodeCatalog } from "./opencodeClientCatalog";
import { OpenCodeSessions } from "./opencodeClientSessions";
import { OpenCodeMessages } from "./opencodeClientMessages";
import { OpenCodeTurnConfig } from "./opencodeClientTurns";
import { OpenCodeInteractive } from "./opencodeClientInteractive";
import { OpenCodeResync } from "./opencodeClientResync";
import { OpenCodeEventStream } from "./opencodeClientEvents";
import type {
  OpenCodeCommand,
  OpenCodeConfigEntry,
  OpenCodeMcpServer,
  OpenCodeMessage,
  OpenCodePlugin,
  OpenCodeResyncOptions,
  OpenCodeSession,
  OpenCodeShell,
  OpenCodeSkill,
  PromptAdmissionInput,
} from "./opencodeClientTypes";

export { OpenCodeHttpError } from "./opencodeClientHttp";
export { stopOpenCodeSseSupervisor } from "./opencodeClientEvents";
export type {
  OpenCodeCommand,
  OpenCodeConfigEntry,
  OpenCodeMcpServer,
  OpenCodeMessage,
  OpenCodePlugin,
  OpenCodeResyncOptions,
  OpenCodeSession,
  OpenCodeShell,
  OpenCodeSkill,
  OpenCodePromptPart,
  OpenCodeSkillAttachment,
  PromptAdmissionInput,
} from "./opencodeClientTypes";

export class OpenCodeClient {
  private currentDirectory: string;
  private readonly http: OpenCodeHttp;
  private readonly catalog: OpenCodeCatalog;
  private readonly turns: OpenCodeTurnConfig;
  private readonly sessions: OpenCodeSessions;
  private readonly messages: OpenCodeMessages;
  private readonly interactive: OpenCodeInteractive;
  private readonly resync: OpenCodeResync;
  private readonly events: OpenCodeEventStream;

  constructor(
    readonly baseUrl: string,
    currentDirectory: string,
  ) {
    this.currentDirectory = currentDirectory;
    this.http = new OpenCodeHttp(baseUrl, () => this.currentDirectory);
    this.catalog = new OpenCodeCatalog(this.http);
    this.turns = new OpenCodeTurnConfig(this.http, () =>
      this.catalog.listModels(),
    );
    this.sessions = new OpenCodeSessions(this.http, this.turns);
    this.messages = new OpenCodeMessages(this.http);
    this.interactive = new OpenCodeInteractive(this.http);
    this.resync = new OpenCodeResync(
      this.http,
      this.sessions,
      this.messages,
      this.interactive,
    );
    this.events = new OpenCodeEventStream(
      this.http,
      this.interactive,
      this.resync,
    );
  }

  /** Follow an external session move without dropping the live stream or the
   * pending permission/form maps that stream populated. */
  setDirectory(directory: string): void {
    this.currentDirectory = directory;
  }

  get directory(): string {
    return this.currentDirectory;
  }

  async getSession(sessionID: string): Promise<OpenCodeSession> {
    return this.sessions.getSession(sessionID);
  }

  async listActiveSessions(): Promise<string[]> {
    return this.sessions.listActiveSessions();
  }

  async getMessages(
    sessionID: string,
    options: { order?: "asc" | "desc"; maxMessages?: number } = {},
  ): Promise<OpenCodeMessage[]> {
    return this.messages.getMessages(sessionID, options);
  }

  async createSession(input: {
    title?: string;
    permission?: unknown;
  }): Promise<OpenCodeSession> {
    return this.sessions.createSession(input);
  }

  async updateSession(
    sessionID: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    return this.sessions.updateSession(sessionID, body);
  }

  async forkSession(
    sessionID: string,
    directory: string,
  ): Promise<OpenCodeSession> {
    return this.sessions.forkSession(sessionID, directory);
  }

  async abortSession(sessionID: string): Promise<void> {
    return this.sessions.abortSession(sessionID);
  }

  async deleteSession(sessionID: string): Promise<void> {
    return this.sessions.deleteSession(sessionID);
  }

  async purgeSession(sessionID: string): Promise<void> {
    return this.sessions.purgeSession(sessionID);
  }

  async revertSession(sessionID: string, messageID: string): Promise<void> {
    return this.sessions.revertSession(sessionID, messageID);
  }

  async summarizeSession(
    sessionID: string,
    model: { providerID: string; modelID: string },
  ): Promise<string | undefined> {
    return this.sessions.summarizeSession(sessionID, model);
  }

  async promptAsync(
    input: PromptAdmissionInput & {
      delivery?: "queue" | "steer";
      onPreSubmissionFailure?: () => void;
    },
  ): Promise<string | undefined> {
    return this.sessions.promptAsync(input);
  }

  async runCommand(input: {
    sessionID: string;
    name: string;
    text?: string;
    model: { providerID: string; modelID: string };
    agent?: string;
    variant?: string;
    onPreSubmissionFailure?: () => void;
  }): Promise<void> {
    return this.sessions.runCommand(input);
  }

  async generateText(input: {
    prompt: string;
    model?: { providerID: string; modelID: string; variant?: string };
    timeoutMs?: number;
  }): Promise<string> {
    return this.sessions.generateText(input);
  }

  async prompt(
    input: PromptAdmissionInput & { timeoutMs?: number },
  ): Promise<{ info?: Record<string, unknown>; parts?: unknown[] }> {
    return this.sessions.prompt(input);
  }

  async replyPermission(
    requestID: string,
    reply: "once" | "always" | "reject",
  ): Promise<void> {
    return this.interactive.replyPermission(requestID, reply);
  }

  async replyQuestion(requestID: string, answers: string[][]): Promise<void> {
    return this.interactive.replyQuestion(requestID, answers);
  }

  async rejectQuestion(requestID: string): Promise<void> {
    return this.interactive.rejectQuestion(requestID);
  }

  async subscribeEvents(
    sessionId: string,
    onEvent: (event: Record<string, unknown>) => void,
    onEnd?: (context?: SseEndContext) => void,
    resync?: OpenCodeResyncOptions,
  ): Promise<void> {
    return this.events.subscribeEvents(sessionId, onEvent, onEnd, resync);
  }

  async resyncEvents(sessionId: string): Promise<void> {
    return this.events.resyncEvents(sessionId);
  }

  async closeEvents(sessionId: string): Promise<void> {
    return this.events.closeEvents(sessionId);
  }

  async listSavedPermissions(): Promise<SavedPermission[]> {
    return this.catalog.listSavedPermissions();
  }

  async deleteSavedPermission(id: string): Promise<void> {
    return this.catalog.deleteSavedPermission(id);
  }

  async getConfig(): Promise<OpenCodeConfigEntry[]> {
    return this.catalog.getConfig();
  }

  async listPlugins(): Promise<OpenCodePlugin[]> {
    return this.catalog.listPlugins();
  }

  async checkPluginUpdates(target?: string): Promise<OpenCodePlugin[]> {
    return this.catalog.checkPluginUpdates(target);
  }

  async updatePlugins(targets: string[]): Promise<void> {
    return this.catalog.updatePlugins(targets);
  }

  async listModels(): Promise<unknown[]> {
    return this.catalog.listModels();
  }

  async listProviders(): Promise<unknown[]> {
    return this.catalog.listProviders();
  }

  async listAgents(): Promise<unknown[]> {
    return this.catalog.listAgents();
  }

  async listShells(): Promise<OpenCodeShell[]> {
    return this.catalog.listShells();
  }

  async getShell(id: string): Promise<OpenCodeShell> {
    return this.catalog.getShell(id);
  }

  async deleteShell(id: string): Promise<void> {
    return this.catalog.deleteShell(id);
  }

  async shellOutput(
    id: string,
    options?: { cursor?: number; limit?: number },
  ): Promise<{ output: string; cursor: number; truncated: boolean }> {
    return this.catalog.shellOutput(id, options);
  }

  async listSkills(): Promise<OpenCodeSkill[]> {
    return this.catalog.listSkills();
  }

  async listMcp(): Promise<OpenCodeMcpServer[]> {
    return this.catalog.listMcp();
  }

  async listCommands(): Promise<OpenCodeCommand[]> {
    return this.catalog.listCommands();
  }

  async getInfo(): Promise<{ version: string; pid: number } | undefined> {
    return this.catalog.getInfo();
  }

  async getDefaultModel(): Promise<
    { providerID: string; modelID: string; alias?: string } | undefined
  > {
    return this.catalog.getDefaultModel();
  }
}
