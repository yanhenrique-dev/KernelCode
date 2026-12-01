import type { RefObject } from "react";
import { Loader } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { Modal, ModalBody } from "../../../shared/ui/Modal";
import type { Session } from "../../sessions/model/session";
import { ResourcePressureConsumers } from "./ResourcePressureConsumers";
import { ResourcePressureProcessList } from "./ResourcePressureProcessList";
import { ResourcePressureSummary } from "./ResourcePressureSummary";
import { hasConsumerRows, type MemoryUsage } from "./resourcePressureView";
import type {
  Consumers,
  ConsumerTab,
  OwnedProcess,
  StopWork,
} from "./resourcePressureTypes";

type PressureSnapshot = {
  active: boolean;
  reasons: string[];
  cpuPercent: number | null;
};

type Props = {
  pressure: PressureSnapshot;
  reasons: string[];
  memory: MemoryUsage | null;
  consumers: Consumers;
  consumerTab: ConsumerTab;
  onConsumerTabChange: (tab: ConsumerTab) => void;
  error: string;
  stopError: string;
  loading: boolean;
  processes: OwnedProcess[];
  sessions: RefObject<Session[]>;
  stopping?: string;
  stopWork: StopWork;
  onStopAgent: (id: string) => void | Promise<unknown>;
  onStopSession: (id: string) => void | Promise<unknown>;
  onClose: () => void;
};

/** Dialog composition; every section keeps the notice's original order. */
export function ResourcePressureDialog({
  pressure,
  reasons,
  memory,
  consumers,
  consumerTab,
  onConsumerTabChange,
  error,
  stopError,
  loading,
  processes,
  sessions,
  stopping,
  stopWork,
  onStopAgent,
  onStopSession,
  onClose,
}: Props) {
  const { t } = useLocale();
  const hasConsumers = hasConsumerRows(consumers);
  return (
    <Modal
      title={t("notice.resource.open_manager")}
      size="sm"
      onClose={onClose}
    >
      <ModalBody className="text-[13px]">
        <ResourcePressureSummary
          active={pressure.active}
          reasons={reasons}
          showCpu={pressure.reasons.includes("CPU saturation")}
          cpuPercent={pressure.cpuPercent}
          memory={memory}
        />
        {hasConsumers ? (
          <ResourcePressureConsumers
            consumers={consumers}
            tab={consumerTab}
            onTabChange={onConsumerTabChange}
          />
        ) : null}
        {error ? (
          <p
            role="alert"
            title={error}
            className="mt-3 text-[12px] text-red-500 dark:text-red-400"
          >
            {t("notice.resource.load_error")}
          </p>
        ) : null}
        {stopError ? (
          <p
            role="alert"
            title={stopError}
            className="mt-3 text-[12px] text-red-500 dark:text-red-400"
          >
            {t("notice.resource.stop_error")}
          </p>
        ) : null}
        {loading && !processes.length && !hasConsumers ? (
          <p
            role="status"
            className="flex items-center justify-center gap-2 py-8 text-[12px] text-content/50"
          >
            <Loader className="size-3.5 animate-spin" aria-hidden="true" />
            {t("notice.resource.checking")}
          </p>
        ) : !processes.length && !hasConsumers && !error ? (
          <p className="py-6 text-center text-[12px] leading-relaxed text-content/50">
            {pressure.active
              ? t("notice.resource.no_running_active")
              : t("notice.resource.no_running")}
          </p>
        ) : null}
        {processes.length ? (
          <ResourcePressureProcessList
            processes={processes}
            sessions={sessions}
            stopping={stopping}
            stopWork={stopWork}
            onStopAgent={onStopAgent}
            onStopSession={onStopSession}
          />
        ) : null}
      </ModalBody>
    </Modal>
  );
}
