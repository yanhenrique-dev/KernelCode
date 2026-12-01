import { useEffect, useState, type RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { Session } from "../../sessions/model/session";
import { ResourcePressureChip } from "./ResourcePressureChip";
import { ResourcePressureDialog } from "./ResourcePressureDialog";
import { memoryUsage, pressureReasons } from "./resourcePressureView";
import { useResourcePressureMonitor } from "./useResourcePressureMonitor";
import { useResourceWork } from "./useResourceWork";

type Props = {
  sessions: RefObject<Session[]>;
  onStopAgent: (id: string) => void | Promise<unknown>;
  onStopSession: (id: string) => void | Promise<unknown>;
  onPressureChange?: (active: boolean) => void;
  /** The footer's slot. Without one, monitoring continues without a notice. */
  chipHost?: HTMLElement | null;
  /** Pill-shaped chip, for the inset layout's footer. */
  insetChip?: boolean;
};

/** Local subscriptions keep resource sampling out of the workspace render loop. */
export function ResourcePressureNotice({
  sessions,
  onStopAgent,
  onStopSession,
  onPressureChange,
  chipHost,
  insetChip = false,
}: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const pressure = useResourcePressureMonitor(onPressureChange);

  useEffect(() => {
    if (!chipHost) setOpen(false);
  }, [chipHost]);

  const {
    processes,
    consumers,
    consumerTab,
    setConsumerTab,
    loading,
    error,
    stopError,
    stopping,
    stopWork,
  } = useResourceWork({
    open,
    chipHost,
  });

  if (!pressure.active && !open) return null;
  const reasons = pressureReasons(pressure, t);
  const memory = memoryUsage(pressure);
  const memoryPercent = memory?.percent ?? null;
  const openManager = () => {
    // Start on the list that explains this alert; the toggle reaches the other.
    setConsumerTab(
      pressure.reasons.includes("Memory pressure") ||
        !pressure.reasons.includes("CPU saturation")
        ? "memory"
        : "cpu",
    );
    setOpen(true);
  };

  return (
    <>
      {pressure.active && chipHost ? (
        <ResourcePressureChip
          chipHost={chipHost}
          open={open}
          insetChip={insetChip}
          reasons={reasons}
          memoryPercent={memoryPercent}
          onOpen={openManager}
        />
      ) : null}
      {open && chipHost ? (
        <ResourcePressureDialog
          pressure={pressure}
          reasons={reasons}
          memory={memory}
          consumers={consumers}
          consumerTab={consumerTab}
          onConsumerTabChange={setConsumerTab}
          error={error}
          stopError={stopError}
          loading={loading}
          processes={processes}
          sessions={sessions}
          stopping={stopping}
          stopWork={stopWork}
          onStopAgent={onStopAgent}
          onStopSession={onStopSession}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
