import { useSyncExternalStore } from "react";
import { UsageChips } from "./UsageFooter";
import type { RateLimitProvider } from "../../providers/model/rateLimits";
import { MonoUsageLimitNotice } from "../../monos/ui/MonoUsageLimitNotice";
import { visibleMonoCompletionMessages } from "../../monos/model/monoMessaging";
import type { HarnessId, Session } from "../model/session";
import type { UserQuestionReply } from "../model/userQuestion";
import { ContextMeter } from "./ContextMeter";
import { MessageQueue } from "./MessageQueue";
import { ModelControlPills, ModelPicker } from "./ModelPicker";
import { QuestionForm } from "./QuestionForm";
import {
  loadModelControls,
  subscribeModelControls,
} from "../../settings/model/settings";

type UsageActions = {
  onDeleteQueuedMessage: (sessionId: string, messageId: string) => void;
  onResumeQueue: (sessionId: string) => void;
  onQuestionReply: (
    sessionId: string,
    requestId: number,
    reply: UserQuestionReply,
  ) => void;
  onQuestionInteraction?: (sessionId: string, requestId: number) => void;
  onModelChange: (sessionId: string, harness: HarnessId, model: string) => void;
  onModelSettingsChange: (
    sessionId: string,
    settings: Record<string, string>,
  ) => void;
  onUsageLimitResume: (sessionId: string) => void;
  onUsageLimitResumeAtReset: (sessionId: string, enabled: boolean) => void;
};

/**
 * The slots stacked above a Mono's composer: completion messages, a pending
 * question, and the plan limit that stopped the turn.
 */
export function SessionUsageSlots({
  session,
  actions,
}: {
  session: Session;
  actions: UsageActions;
}) {
  return (
    <>
      <MessageQueue
        messages={visibleMonoCompletionMessages(session)}
        status={session.queueStatus}
        sendingId={session.sendingQueuedMessageId}
        onDelete={(messageId) =>
          actions.onDeleteQueuedMessage(session.id, messageId)
        }
        onResume={() => actions.onResumeQueue(session.id)}
        variant="messages"
      />
      {session.pendingQuestion ? (
        // The Mono's box keeps a gutter; the card takes it so both edges line
        // up with the composer it belongs to.
        <div className="mb-1.5 px-1.5">
          <QuestionForm
            prompt={session.pendingQuestion}
            onReply={(requestId, reply) =>
              actions.onQuestionReply(session.id, requestId, reply)
            }
            onInteraction={(id) =>
              actions.onQuestionInteraction?.(session.id, id)
            }
          />
        </div>
      ) : null}
      {session.usageLimit ? (
        <MonoUsageLimitNotice
          session={session}
          onModelChange={(harness, model) =>
            actions.onModelChange(session.id, harness, model)
          }
          onResume={() => actions.onUsageLimitResume(session.id)}
          onResumeAtReset={(enabled) =>
            actions.onUsageLimitResumeAtReset(session.id, enabled)
          }
        />
      ) : null}
    </>
  );
}

/** The plan's usage, as the session footer shows it, for a Mono's composer. */
export function MonoComposerTools({ session }: { session: Session }) {
  return (
    <div className="flex shrink-0 items-center gap-0.5 text-[11px] text-content/55 @max-md:hidden">
      <UsageChips
        providers={monoUsageProviders()}
        session={{
          id: session.id,
          harness: session.harness,
          model: session.model,
        }}
        variant="composer"
      />
    </div>
  );
}

export function MonoComposerControls({
  session,
  layout,
  actions,
}: {
  session: Session;
  layout: {
    isEmpty: boolean;
    workCwd: string;
    allowedModelHarnesses?: readonly HarnessId[];
    hotkeys: boolean;
  };
  actions: Pick<UsageActions, "onModelChange" | "onModelSettingsChange">;
}) {
  // A Mono's composer follows the same choice as a session composer: menu or
  // beside the picker. It used to keep the pills regardless of the setting.
  const controlsBeside =
    useSyncExternalStore(subscribeModelControls, loadModelControls) ===
    "beside";
  return (
    <>
      <ModelPicker
        harness={session.harness}
        model={session.model}
        values={session.modelSettings}
        allowedHarnesses={layout.allowedModelHarnesses}
        project={layout.workCwd}
        hideSettings={!controlsBeside}
        hotkeys={layout.hotkeys}
        variant="text"
        labelClassName="@max-sm:hidden"
        onChange={(harness, model) =>
          actions.onModelChange(session.id, harness, model)
        }
        onSettingsChange={(settings) =>
          actions.onModelSettingsChange(session.id, settings)
        }
      />
      {controlsBeside ? (
        <ModelControlPills
          harness={session.harness}
          model={session.model}
          values={session.modelSettings}
          variant="text"
          labelClassName="@max-sm:hidden"
          onSettingsChange={(settings) =>
            actions.onModelSettingsChange(session.id, settings)
          }
        />
      ) : null}
      {/* A Mono is one long conversation; this is how full its current thread
          is. It rotates threads itself, so there is nothing to compact here. */}
      <div className="grid size-6.5 place-items-center rounded-md transition-colors hover:bg-content/8">
        <ContextMeter usage={session.context} empty={layout.isEmpty} />
      </div>
    </>
  );
}

/** The providers whose plan usage a Mono shows by its composer. */
function monoUsageProviders(): RateLimitProvider[] {
  return ["opencode"];
}
