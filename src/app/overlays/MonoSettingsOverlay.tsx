import { MonoSettingsDialog } from "../../features/monos/ui/MonoSettingsDialog";
import {
  monoLook,
  monoState,
  type Mono,
} from "../../features/monos/model/mono";
import type {
  HarnessId,
  RuntimeMode,
  Session,
} from "../../features/sessions/model/session";
import type { Translate } from "../../shared/lib/locale";

type Props = {
  open: boolean;
  mono?: Mono;
  session?: Session;
  t: Translate;
  onModelChange: (sessionId: string, harness: HarnessId, model: string) => void;
  onModelSettingsChange: (
    sessionId: string,
    settings: Record<string, string>,
  ) => void;
  onRuntimeModeChange: (sessionId: string, mode: RuntimeMode) => void;
  onReset: (sessionId: string) => Promise<void>;
  onClose: () => void;
};

/** The Mono settings dialog, rendered over the Mono's chat. */
export function MonoSettingsOverlay({
  open,
  mono,
  session,
  t,
  onModelChange,
  onModelSettingsChange,
  onRuntimeModeChange,
  onReset,
  onClose,
}: Props) {
  if (!open || !mono || !session) return null;
  return (
    <MonoSettingsDialog
      key={mono.id}
      monoId={mono.id}
      agent={monoLook(mono)}
      status={monoState(session, t).status}
      cwd={session.cwd}
      harness={session.harness}
      model={session.model}
      modelSettings={session.modelSettings}
      runtimeMode={session.runtimeMode}
      busy={!!session.busy}
      onModelChange={(harness, model) =>
        onModelChange(session.id, harness, model)
      }
      onModelSettingsChange={(settings) =>
        onModelSettingsChange(session.id, settings)
      }
      onRuntimeModeChange={(mode) => onRuntimeModeChange(session.id, mode)}
      onReset={() => onReset(session.id)}
      onClose={onClose}
    />
  );
}
