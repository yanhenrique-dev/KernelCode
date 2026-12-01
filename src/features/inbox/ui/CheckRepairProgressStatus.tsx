import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import {
  CheckCircle,
  CircleDashed,
  CircleX,
  LoaderCircle,
  type IconComponent,
} from "../../../shared/ui/icons";
import type { RepairItem, RepairState } from "./CheckRepairProgressModel";

const neutral = "text-content/55";
const positive = "text-emerald-700 dark:text-emerald-400";
const negative = "text-rose-700 dark:text-rose-400";
const active = "text-amber-700 dark:text-amber-400";
export const STATE_PRESENTATIONS: Record<
  RepairState,
  {
    labelKey: LocaleKey;
    summaryKey: LocaleKey;
    Icon: IconComponent;
    color: string;
  }
> = {
  repairing: {
    labelKey: "repair.state.repairing_label",
    summaryKey: "repair.state.repairing_summary",
    Icon: LoaderCircle,
    color: active,
  },
  waiting: {
    labelKey: "repair.state.waiting_label",
    summaryKey: "repair.state.waiting_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  refreshing: {
    labelKey: "repair.state.refreshing_label",
    summaryKey: "repair.state.refreshing_summary",
    Icon: LoaderCircle,
    color: neutral,
  },
  stale: {
    labelKey: "repair.state.stale_label",
    summaryKey: "repair.state.stale_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  pass: {
    labelKey: "repair.state.pass_label",
    summaryKey: "repair.state.pass_summary",
    Icon: CheckCircle,
    color: positive,
  },
  fail: {
    labelKey: "repair.state.fail_label",
    summaryKey: "repair.state.fail_summary",
    Icon: CircleX,
    color: negative,
  },
  pending: {
    labelKey: "repair.state.pending_label",
    summaryKey: "repair.state.pending_summary",
    Icon: LoaderCircle,
    color: active,
  },
  cancel: {
    labelKey: "repair.state.cancel_label",
    summaryKey: "repair.state.cancel_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  skipping: {
    labelKey: "repair.state.skipping_label",
    summaryKey: "repair.state.skipping_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  unknown: {
    labelKey: "repair.state.unknown_label",
    summaryKey: "repair.state.unknown_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  stopped: {
    labelKey: "repair.state.stopped_label",
    summaryKey: "repair.state.stopped_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  interrupted: {
    labelKey: "repair.state.interrupted_label",
    summaryKey: "repair.state.interrupted_summary",
    Icon: CircleDashed,
    color: neutral,
  },
  "agent-error": {
    labelKey: "repair.state.agent_error_label",
    summaryKey: "repair.state.agent_error_summary",
    Icon: CircleX,
    color: negative,
  },
};

export const SUMMARY_PLURAL: Partial<Record<RepairState, LocaleKey>> = {
  pass: "repair.state.pass_summary_plural",
  cancel: "repair.state.cancel_summary_plural",
  skipping: "repair.state.skipping_summary_plural",
  unknown: "repair.state.unknown_summary_plural",
};

export function StatusIcon({ state }: { state: RepairState }) {
  const { Icon, color } = STATE_PRESENTATIONS[state];
  return (
    <Icon
      aria-hidden="true"
      strokeWidth={1.75}
      className={`size-3.5 shrink-0 ${color} ${["repairing", "refreshing", "pending"].includes(state) ? "animate-spin motion-reduce:animate-none" : ""}`}
    />
  );
}

export function CheckRepairStatus({ item }: { item: RepairItem }) {
  const { t } = useLocale();
  const status = STATE_PRESENTATIONS[item.state];
  return (
    <span
      data-repair-status
      role="status"
      title={t(STATE_PRESENTATIONS[item.state].summaryKey)}
      className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium ${status.color}`}
    >
      <StatusIcon state={item.state} />
      {t(status.labelKey)}
    </span>
  );
}
