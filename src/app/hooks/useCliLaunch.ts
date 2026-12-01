import { useEffect, useRef } from "react";
import { handleAgentApp } from "../../features/agent-app/model/agentApp";
import {
  CliReceipts,
  receiptKey,
} from "../../features/agent-app/model/cliReceipts";
import {
  CLI_ERRORS,
  cliNamespace,
  signatureOf,
  type CliRequest,
} from "../../features/agent-app/model/cliProtocol";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { listen } from "../../platform/tauri/events";
import { TAURI_EVENTS } from "../../shared/lib/tauriEvents";
import { createCliLaunchContext, createCliLaunchHost } from "./cliLaunchHost";
import type { CliLaunchPorts } from "./cliLaunchPorts";

export type { CliLaunchPorts } from "./cliLaunchPorts";

/**
 * Answers CLI requests for the app namespace: sessions, drafts, notes,
 * artifacts, worktrees, Mono habits and agent files. The listener is mounted
 * once and reads the newest ports through a ref, so `App` can rebuild them on
 * every render without resubscribing.
 */
export function useCliLaunch(ports: CliLaunchPorts) {
  const current = useRef(ports);
  current.current = ports;
  const receipts = useRef(new CliReceipts());
  // Worktree operations resolve from the ports of the render that mounted the
  // listener, not from the newest ones.
  const mountPorts = useRef(ports);

  useEffect(() => {
    const listening = listen<CliRequest>(
      TAURI_EVENTS.CONTROL_REQUEST,
      ({ payload }) => {
        const respond = current.current.reply;
        const handle = async () => {
          const { sessions: sessionPort } = current.current;
          if (cliNamespace(payload.namespace) === "control") {
            return orchestrator.handle(
              payload.sessionId,
              payload.requestId,
              payload.action,
              payload.input,
            );
          }
          const source = sessionPort.ref.current.find(
            (session) => session.id === payload.sessionId,
          );
          if (
            !source ||
            source.inboxAsk ||
            source.orchestrationLeadId ||
            orchestrator.run(source.id)
          )
            throw new Error(CLI_ERRORS.unavailableSession);
          const key = receiptKey(source.id, payload.requestId);
          const signature = signatureOf(payload.action, payload.input);
          const previous = receipts.current.get(key);
          if (previous) {
            if (previous.signature !== signature)
              throw new Error(CLI_ERRORS.receiptConflict);
            return previous.promise;
          }
          const context = createCliLaunchContext(
            source,
            current.current,
            mountPorts.current.worktrees,
          );
          const promise = handleAgentApp(
            source,
            payload.requestId,
            payload.action,
            payload.input,
            createCliLaunchHost(context),
          );
          receipts.current.remember(key, { signature, promise });
          void promise.catch(() => receipts.current.forget(key, promise));
          return promise;
        };
        void handle()
          .then(
            (result) => respond.respond(payload.id, { ok: true, result }),
            (error: unknown) =>
              respond.respond(payload.id, {
                ok: false,
                error: error instanceof Error ? error.message : String(error),
              }),
          )
          .catch(respond.onError);
      },
    );
    return () => {
      void listening.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);
}
