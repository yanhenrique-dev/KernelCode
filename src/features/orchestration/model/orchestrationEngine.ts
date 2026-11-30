import type { HarnessId, Session } from "../../sessions/model/session";
import type { HarnessEvent } from "../../../integrations/harness/core/types";
import type {
  OrchestrationChoice,
  OrchestrationProposal,
} from "./orchestrationPlan";
import type { OrchestrationRun, OrchestrationTask } from "./orchestrationState";
import type { OrchestrationHost } from "./orchestrationPrompt";
import {
  orchestrationStorage as storage,
  type OrchestrationStorage,
} from "../data/orchestrationStorage";
import { OrchestrationRuntime } from "./orchestrationRuntime";
import { hydrate, start, startApproved } from "./orchestrationLaunch";
import { handleControl } from "./orchestrationControl";
import {
  cancelTask,
  deleteSession,
  resumeBlocker,
  stopForSession,
  stopRun,
  submissionError,
} from "./orchestrationLifecycle";
import { observe, pump } from "./orchestrationDispatch";
import { syncOrchestrator } from "./orchestrationSync";
import { leadPrompt } from "./orchestrationMessages";

/**
 * Public facade for the orchestration model. The state and the individual
 * flows live in focused modules; this class preserves the API and keeps the
 * composition (and the pump hook) in one place.
 */
export class Orchestrator {
  private readonly core: OrchestrationRuntime;

  constructor(store: OrchestrationStorage = storage) {
    this.core = new OrchestrationRuntime(store);
    this.core.pumpHook = () => {
      void pump(this.core);
    };
    this.core.syncHook = () => {
      syncOrchestrator(this.core);
    };
  }

  bind(host: OrchestrationHost) {
    this.core.bind(host);
  }

  subscribe = (listener: () => void) => this.core.subscribe(listener);

  snapshot = () => this.core.snapshot();

  run(id: string) {
    return this.core.run(id);
  }

  forSession(id: string) {
    return this.core.forSession(id);
  }

  resumeBlocker(leadId: string, checkoutCwd?: string): Session | undefined {
    return resumeBlocker(this.core, leadId, checkoutCwd);
  }

  resumeLeadBusy(leadId: string): boolean {
    return !!this.core.host?.session(leadId)?.busy;
  }

  hydrate(id: string) {
    return hydrate(this.core, id);
  }

  start(
    leadId: string,
    allowedHarnesses: HarnessId[],
    maxWorkers: number,
    approved?: {
      proposalId: string;
      allowedModels: OrchestrationChoice[];
      tasks: OrchestrationTask[];
    },
  ) {
    return start(this.core, leadId, allowedHarnesses, maxWorkers, approved);
  }

  startApproved(
    leadId: string,
    proposalId: string,
    proposal: OrchestrationProposal,
  ) {
    return startApproved(this.core, leadId, proposalId, proposal);
  }

  submissionError(id: string, managed = false): string | null {
    return submissionError(this.core, id, managed);
  }

  prompt(id: string, prompt: string): string {
    return leadPrompt(this.core, id, prompt);
  }

  handle(
    leadId: string,
    requestId: string,
    action: string,
    input: Record<string, unknown>,
  ): Promise<unknown> {
    return handleControl(this.core, leadId, requestId, action, input);
  }

  pendingInput(task: OrchestrationTask) {
    return this.core.pendingInput(task);
  }

  waitingFor(run: OrchestrationRun, task: OrchestrationTask) {
    return this.core.waitingFor(run, task);
  }

  cancelTask(leadId: string, taskId: string) {
    return cancelTask(this.core, leadId, taskId);
  }

  stopRun(leadId: string) {
    return stopRun(this.core, leadId);
  }

  stopForSession(id: string): Promise<void> | null {
    return stopForSession(this.core, id);
  }

  /** Drain control writes before the database removes a lead or one of its workers. */
  deleteSession(id: string, remove: () => Promise<void>): Promise<void> {
    return deleteSession(this.core, id, remove);
  }

  sync() {
    syncOrchestrator(this.core);
  }

  observe(id: string, event: HarnessEvent) {
    observe(this.core, id, event);
  }
}

export const orchestrator = new Orchestrator();
