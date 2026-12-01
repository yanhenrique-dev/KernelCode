import { useEffect, useState } from "react";
import {
  loadOwnedProcesses,
  loadResourceConsumers,
} from "./resourcePressureApi";
import type {
  Consumers,
  ConsumerTab,
  OwnedProcess,
  StopWork,
} from "./resourcePressureTypes";

const NO_CONSUMERS: Consumers = { memory: [], cpu: [] };

type Options = {
  open: boolean;
  chipHost?: HTMLElement | null;
};

/**
 * Owns the dialog's monitors and stop controls. Polling starts only while the
 * dialog is open; closing it clears both timers and in-flight state.
 */
export function useResourceWork({ open, chipHost }: Options) {
  const [processes, setProcesses] = useState<OwnedProcess[]>([]);
  const [consumers, setConsumers] = useState<Consumers>(NO_CONSUMERS);
  const [consumerTab, setConsumerTab] = useState<ConsumerTab>("memory");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [stopError, setStopError] = useState("");
  const [stopping, setStopping] = useState<string>();

  useEffect(() => {
    if (!open || !chipHost) return;
    let alive = true;
    let timer = 0;
    setLoading(true);
    const refresh = async () => {
      const [work, usage] = await Promise.allSettled([
        loadOwnedProcesses(),
        loadResourceConsumers(),
      ]);
      if (!alive) return;
      if (work.status === "fulfilled") {
        const rows = work.value;
        // Keep controls under the pointer while CPU usage changes between polls.
        setProcesses((previous) => {
          const remaining = new Map(rows.map((row) => [row.identity, row]));
          const ordered: OwnedProcess[] = [];
          for (const old of previous) {
            const row = remaining.get(old.identity);
            if (row) ordered.push(row);
            remaining.delete(old.identity);
          }
          const sessionOrder = new Map(
            [...new Set(previous.map((row) => row.sessionId))].map(
              (id, index) => [id, index],
            ),
          );
          return [...ordered, ...remaining.values()].sort(
            (a, b) =>
              (sessionOrder.get(a.sessionId) ?? sessionOrder.size) -
              (sessionOrder.get(b.sessionId) ?? sessionOrder.size),
          );
        });
        setError("");
      } else {
        setError(String(work.reason));
      }
      // A consumer failure must not hide the stop controls; the section
      // simply stays out until a poll succeeds.
      if (usage.status === "fulfilled") setConsumers(usage.value);
      setLoading(false);
      timer = window.setTimeout(refresh, 3_000);
    };
    void refresh();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, stopping, chipHost]);

  const stopWork: StopWork = async (identity, stop) => {
    setStopError("");
    setStopping(identity);
    try {
      await stop();
    } catch (error) {
      setStopError(String(error));
    } finally {
      setStopping(undefined);
    }
  };

  return {
    processes,
    consumers,
    consumerTab,
    setConsumerTab,
    loading,
    error,
    stopError,
    stopping,
    stopWork,
  };
}
