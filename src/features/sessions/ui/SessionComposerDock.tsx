import type { ComponentProps } from "react";

import type { MonoLook } from "../../monos/model/mono";
import { MonoComposer } from "../../monos/ui/MonoComposer";
import type { TaskListSnapshot } from "../model/taskList";
import type { Session } from "../model/session";
import { Composer } from "./Composer";
import { ComposerTaskDock } from "./ComposerTaskDock";
import { ProviderConnectionBanner } from "./ProviderConnectionBanner";
import {
  MonoComposerControls,
  MonoComposerTools,
  SessionUsageSlots,
} from "./SessionUsageSlots";
import type {
  SessionBodyActions,
  SessionBodyComposer,
  SessionBodyLayout,
} from "./sessionBodyProps";

type Props = {
  session: Session;
  layout: SessionBodyLayout;
  workCwd: string;
  composer: SessionBodyComposer;
  actions: SessionBodyActions;
  agent?: MonoLook;
  taskList: TaskListSnapshot | null;
  showTaskDock: boolean;
  composerProps: ComponentProps<typeof Composer>;
};

/** The composer docked under the transcript, for a session or a Mono. */
export function SessionComposerDock({
  session,
  layout,
  workCwd,
  composer,
  actions,
  agent,
  taskList,
  showTaskDock,
  composerProps,
}: Props) {
  return (
    <div
      ref={composer.dockMotion.dockedRef}
      data-session-composer
      inert={composer.btw.open}
      className="mx-auto w-full max-w-4xl shrink-0"
    >
      {agent ? (
        <>
          <SessionUsageSlots session={session} actions={actions} />
          <MonoComposer
            key={session.id}
            sessionId={session.id}
            name={agent.name}
            enabled={layout.visible}
            quoteRequest={composer.quoteRequest}
            onQuoteRequestConsumed={actions.onQuoteConsumed}
            onDraftChange={(text) => {
              composer.draftRef.current = text;
            }}
            focusToken={
              layout.focused && layout.composerFocused
                ? layout.composerFocusToken
                : undefined
            }
            onFocus={() => actions.onFocus(session.id)}
            onSubmit={(text, attachments) =>
              actions.onSubmit(session.id, text, attachments)
            }
            // The plan's usage, as the session footer shows it,
            // which a Mono in full view covers. Its account moves
            // with the usage-limit notice, not here. A narrow chat
            // drops it first, then shows the model controls as icons.
            tools={
              layout.monoComposerUsage ? (
                <MonoComposerTools session={session} />
              ) : undefined
            }
            controls={
              <MonoComposerControls
                session={session}
                layout={{
                  isEmpty: layout.isEmpty,
                  workCwd,
                  allowedModelHarnesses: composer.allowedModelHarnesses,
                  hotkeys: layout.focused && !composer.btw.open,
                }}
                actions={actions}
              />
            }
          />
        </>
      ) : (
        <>
          <ProviderConnectionBanner
            harness={session.harness}
            onOpenSettings={actions.onOpenProviderSettings}
          />
          {showTaskDock && taskList ? (
            <ComposerTaskDock
              items={taskList.items}
              explanation={taskList.explanation}
              inset={layout.dockComposer}
            />
          ) : null}
          <Composer key={session.id} {...composerProps} />
        </>
      )}
    </div>
  );
}
