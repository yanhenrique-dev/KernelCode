import { invoke } from "../../../platform/tauri/invoke";
import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Loader,
} from "../../../shared/ui/icons";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import { Modal, ModalBody } from "../../../shared/ui/Modal";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import {
  sessionDisplayTitle,
  type Session,
} from "../../sessions/model/session";
import {
  emptyPressure,
  samplePressure,
  type PressureState,
  type ResourceSample,
} from "../model/resourcePressure";

type OwnedProcess = {
  pid: number;
  identity: string;
  sessionId: string;
  cwd: string;
  command: string;
  cpuPercent: number;
  memoryBytes: number;
  agent: boolean;
};
type ConsumerRow = {
  pid: number;
  name: string;
  processes: number;
  cpuPercent: number;
  memoryBytes: number;
  own: boolean;
};
type Consumers = { memory: ConsumerRow[]; cpu: ConsumerRow[] };
const NO_CONSUMERS: Consumers = { memory: [], cpu: [] };
type ConsumerTab = "memory" | "cpu";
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
  const { locale, t } = useLocale();
  const [pressure, setPressure] = useState<PressureState>(emptyPressure);
  const [open, setOpen] = useState(false);
  const [processes, setProcesses] = useState<OwnedProcess[]>([]);
  const [consumers, setConsumers] = useState<Consumers>(NO_CONSUMERS);
  const [consumerTab, setConsumerTab] = useState<ConsumerTab>("memory");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [stopError, setStopError] = useState("");
  const [stopping, setStopping] = useState<string>();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  useEffect(() => {
    onPressureChange?.(pressure.active);
  }, [pressure.active, onPressureChange]);

  useEffect(() => {
    if (!chipHost) setOpen(false);
  }, [chipHost]);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let lastTick = performance.now();
    let stalls = 0;
    let lastPoll = lastTick;
    let state = emptyPressure();
    let polling = false;
    const tick = () => {
      const now = performance.now();
      if (document.hidden) {
        stalls = 0;
        lastPoll = now;
        state = { ...state, high: 0, low: 0 };
      } else {
        const delay = now - lastTick - 500;
        if (delay > 100) stalls += delay;
        if (!polling && now - lastPoll >= 3_000) {
          const stallShare = Math.min(1, stalls / (now - lastPoll));
          stalls = 0;
          lastPoll = now;
          polling = true;
          void invoke<Omit<ResourceSample, "stallShare">>("resource_usage")
            .then((usage) => {
              if (!alive) return;
              const sample = { ...usage, stallShare };
              state = samplePressure(state, sample, now);
              setPressure((previous) =>
                previous.active === state.active &&
                previous.reasons.join() === state.reasons.join() &&
                (!state.active ||
                  (previous.cpuPercent === state.cpuPercent &&
                    previous.memoryTotal === state.memoryTotal &&
                    previous.memoryAvailable === state.memoryAvailable))
                  ? previous
                  : state,
              );
            })
            .catch(() => {})
            .finally(() => {
              polling = false;
            });
        }
      }
      lastTick = now;
      timer = window.setTimeout(tick, 500);
    };
    timer = window.setTimeout(tick, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!open || !chipHost) return;
    let alive = true;
    let timer = 0;
    setLoading(true);
    const refresh = async () => {
      const [work, usage] = await Promise.allSettled([
        invoke<OwnedProcess[]>("resource_processes"),
        invoke<Consumers>("resource_consumers"),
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

  if (!pressure.active && !open) return null;
  const sessionFor = (id: string) =>
    sessions.current.find((session) => session.id === id);
  const titleFor = (id: string) => {
    const session = sessionFor(id);
    return session
      ? sessionDisplayTitle(session.title, session.harness, t)
      : t("notice.resource.background_work");
  };
  const stopWork = async (
    identity: string,
    stop: () => void | Promise<unknown>,
  ) => {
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
  const groups = new Map<string, OwnedProcess[]>();
  for (const process of processes) {
    const group = groups.get(process.sessionId);
    if (group) group.push(process);
    else groups.set(process.sessionId, [process]);
  }
  const reasons = pressure.reasons.map((reason) =>
    reason === "CPU saturation"
      ? t("notice.resource.reason.cpu")
      : reason === "Memory pressure"
        ? t("notice.resource.reason.memory")
        : t("notice.resource.reason.slow"),
  );
  const memoryTotal = pressure.memoryTotal;
  const memoryAvailable = pressure.memoryAvailable;
  const memoryUsed =
    memoryTotal != null && memoryAvailable != null
      ? Math.max(0, memoryTotal - memoryAvailable)
      : null;
  const memoryPercent =
    memoryUsed != null && memoryTotal
      ? Math.min(100, Math.round((memoryUsed / memoryTotal) * 100))
      : null;
  const consumerRows =
    consumerTab === "memory" ? consumers.memory : consumers.cpu;
  const hasConsumers = consumers.memory.length > 0 || consumers.cpu.length > 0;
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
      {pressure.active && chipHost
        ? createPortal(
            <button
              type="button"
              aria-label={t("notice.resource.title")}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={openManager}
              title={`${reasons.join(" · ")}${
                memoryPercent != null ? ` · ${memoryPercent}%` : ""
              } · ${t("notice.resource.review_title")}`}
              className={`inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap ${insetChip ? "rounded-full px-2" : "rounded-md px-1.5"} text-content/55 transition-colors hover:bg-content/8 hover:text-content focus-visible:outline-2 focus-visible:outline-accent ${open ? "bg-content/8 text-content" : ""}`}
            >
              <CircleAlert
                className="size-3.5 shrink-0 text-amber-500 dark:text-amber-400"
                strokeWidth={1.75}
                aria-hidden
              />
              <span>{t("notice.resource.badge")}</span>
            </button>,
            chipHost,
          )
        : null}
      {open && chipHost ? (
        <Modal
          title={t("notice.resource.open_manager")}
          size="sm"
          onClose={() => setOpen(false)}
        >
          <ModalBody className="text-[13px]">
            <div className="flex items-start gap-2.5 rounded-lg bg-content/[0.04] px-3 py-2.5">
              {pressure.active ? (
                <CircleAlert
                  className="mt-0.5 size-4 shrink-0 text-amber-500 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <Check
                  className="mt-0.5 size-4 shrink-0 text-emerald-500"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="text-[12px] font-medium">
                  {pressure.active
                    ? reasons.join(" · ")
                    : t("notice.resource.back_to_normal")}
                </p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-content/55">
                  {pressure.active
                    ? t("notice.resource.active_desc")
                    : t("notice.resource.cleared_desc")}
                </p>
                {memoryUsed != null &&
                memoryAvailable != null &&
                memoryTotal != null &&
                memoryPercent != null ? (
                  <div className="mt-2">
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={memoryPercent}
                      aria-label={t("notice.resource.memory_usage")}
                      className="h-1.5 overflow-hidden rounded-full bg-content/10"
                    >
                      <div
                        className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${
                          memoryPercent >= 90 ? "bg-red-400" : "bg-amber-400"
                        }`}
                        style={{ transform: `scaleX(${memoryPercent / 100})` }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] tabular-nums text-content/45">
                      {t("notice.resource.memory_line", {
                        used: formatMemory(memoryUsed, getIntlLocale(locale)),
                        total: formatMemory(
                          memoryTotal,
                          getIntlLocale(locale),
                        ),
                        free: formatMemory(
                          memoryAvailable,
                          getIntlLocale(locale),
                        ),
                      })}
                    </p>
                  </div>
                ) : null}
                {pressure.active &&
                pressure.reasons.includes("CPU saturation") &&
                pressure.cpuPercent != null ? (
                  <p className="mt-1 text-[11px] tabular-nums text-content/45">
                    {t("notice.resource.cpu_line", {
                      percent: Math.round(pressure.cpuPercent),
                    })}
                  </p>
                ) : null}
              </div>
            </div>
            {hasConsumers ? (
              <section
                className="mt-4"
                aria-label={t("notice.resource.consumers.title")}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium text-content/45">
                    {t("notice.resource.consumers.title")}
                  </p>
                  <div
                    role="group"
                    aria-label={t("notice.resource.consumers.title")}
                    className="flex items-center gap-0.5 rounded-md bg-content/[0.05] p-0.5"
                  >
                    {(["memory", "cpu"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        aria-pressed={consumerTab === tab}
                        onClick={() => setConsumerTab(tab)}
                        className={`rounded px-1.5 py-0.5 text-[11px] ${
                          consumerTab === tab
                            ? "bg-content/10 text-content/80"
                            : "text-content/40 hover:text-content/65"
                        }`}
                      >
                        {t(
                          tab === "memory"
                            ? "notice.resource.consumers.memory"
                            : "notice.resource.consumers.cpu",
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                <div
                  role="list"
                  aria-label={t("notice.resource.consumers.title")}
                  className="divide-y divide-stroke/60"
                >
                  {consumerRows.map((row) => (
                    <div
                      key={row.name}
                      role="listitem"
                      data-resource-consumer={row.name}
                      className="flex items-center gap-2 py-1.5 text-[12px]"
                    >
                      <span
                        className="min-w-0 flex-1 truncate"
                        title={`${row.name}${row.processes > 1 ? ` · ${t("notice.resource.processes_many", { count: row.processes })}` : ""}`}
                      >
                        {row.name}
                        {row.processes > 1 ? (
                          <span className="ml-1 text-[10px] text-content/35">
                            ×{row.processes}
                          </span>
                        ) : null}
                      </span>
                      {row.own ? (
                        <span
                          className="shrink-0 rounded bg-content/[0.06] px-1 py-0.5 text-[9.5px] font-medium text-content/45"
                          title={t("notice.resource.consumers.own")}
                        >
                          KernelCode
                        </span>
                      ) : null}
                      <span className="w-14 shrink-0 text-right tabular-nums text-content/60">
                        {consumerTab === "memory"
                          ? formatMemory(
                              row.memoryBytes,
                              getIntlLocale(locale),
                            )
                          : `${Math.round(row.cpuPercent)}%`}
                      </span>
                      <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-content/35">
                        {consumerTab === "memory"
                          ? `${Math.round(row.cpuPercent)}%`
                          : formatMemory(
                              row.memoryBytes,
                              getIntlLocale(locale),
                            )}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[10px] leading-snug text-content/30">
                  {t("notice.resource.consumers.hint")}
                </p>
              </section>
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
              <>
                <p className="mt-4 mb-1 text-[11px] font-medium text-content/45">
                  {groups.size === 1
                    ? t("notice.resource.running_one")
                    : t("notice.resource.running_many", {
                        count: groups.size,
                      })}
                </p>
                <div
                  ref={lockOverscroll}
                  role="list"
                  aria-label={t("notice.resource.running_sessions")}
                  className="max-h-[min(320px,45dvh)] divide-y divide-stroke overflow-y-auto overscroll-contain"
                >
                  {[...groups].map(([id, rows]) => {
                    const session = sessionFor(id);
                    const title = titleFor(id);
                    const memory = rows.reduce(
                      (sum, row) => sum + row.memoryBytes,
                      0,
                    );
                    return (
                      <div
                        key={id}
                        role="listitem"
                        data-resource-session={id}
                        className="py-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-content/5 text-content/50">
                            {session ? (
                              <HarnessIcon harness={session.harness} />
                            ) : (
                              <CircleAlert
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span
                            className="min-w-0 flex-1 truncate font-medium"
                            title={title}
                          >
                            {title}
                          </span>
                          {session ? (
                            <button
                              type="button"
                              aria-label={t("notice.resource.stop_session_aria", {
                                title,
                              })}
                              title={t("notice.resource.stop_pause")}
                              disabled={!!stopping}
                              className="flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-content/6 px-2.5 text-[12px] text-content/70 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 dark:hover:text-red-400"
                              onClick={() =>
                                void stopWork(`session:${id}`, () =>
                                  onStopSession(id),
                                )
                              }
                            >
                              {stopping === `session:${id}` ? (
                                <>
                                  <Loader
                                    className="size-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                  {t("notice.resource.stopping")}
                                </>
                              ) : (
                                t("notice.resource.stop")
                              )}
                            </button>
                          ) : null}
                        </div>
                        <details className="group/processes ml-[34px] mt-0.5">
                          <summary className="flex cursor-pointer list-none items-center gap-1 text-[11px] text-content/45 hover:text-content/75 [&::-webkit-details-marker]:hidden">
                            <ChevronDown
                              className="size-3 shrink-0 -rotate-90 transition-transform group-open/processes:rotate-0"
                              aria-hidden="true"
                            />
                            {rows.length === 1
                              ? t("notice.resource.processes_one", {
                                  count: rows.length,
                                })
                              : t("notice.resource.processes_many", {
                                  count: rows.length,
                                })}{" "}
                            · {t("notice.resource.usage_memory", {
                              memory: formatMemory(
                                memory,
                                getIntlLocale(locale),
                              ),
                            })}
                          </summary>
                          <div className="mt-2 space-y-2 border-l border-stroke pl-2.5">
                            {rows.map((process) => (
                              <div
                                key={process.identity}
                                className="flex min-w-0 items-center gap-2"
                              >
                                <div className="min-w-0 flex-1">
                                  <code
                                    className="block truncate text-[11px] text-content/65"
                                    title={process.command}
                                  >
                                    {process.command}
                                  </code>
                                  <p
                                    className="truncate text-[10px] tabular-nums text-content/40"
                                    title={process.cwd}
                                  >
                                    {process.cpuPercent.toFixed(0)}% CPU ·{" "}
                                    {formatMemory(
                                      process.memoryBytes,
                                      getIntlLocale(locale),
                                    )}{" "}
                                    · PID {process.pid}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  aria-label={
                                    process.agent
                                      ? t("notice.resource.stop_aria_agent", {
                                          title,
                                          pid: process.pid,
                                        })
                                      : t("notice.resource.stop_aria_tool", {
                                          title,
                                          pid: process.pid,
                                        })
                                  }
                                  title={
                                    process.agent
                                      ? t("notice.resource.interrupt_agent")
                                      : t("notice.resource.stop_tool_hint")
                                  }
                                  disabled={
                                    !!stopping || (process.agent && !session)
                                  }
                                  className="shrink-0 rounded px-1.5 py-1 text-[11px] text-content/50 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 dark:hover:text-red-400"
                                  onClick={() =>
                                    void stopWork(process.identity, () =>
                                      process.agent
                                        ? onStopAgent(id)
                                        : invoke("resource_stop_tool", {
                                            pid: process.pid,
                                            identity: process.identity,
                                          }),
                                    )
                                  }
                                >
                                  {stopping === process.identity
                                    ? t("notice.resource.stopping")
                                    : t("notice.resource.stop")}
                                </button>
                              </div>
                            ))}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 border-t border-stroke pt-3 text-[11px] text-content/40">
                  {t("notice.resource.footer")}
                </p>
              </>
            ) : null}
          </ModalBody>
        </Modal>
      ) : null}
    </>
  );
}

/** NumberFormat instances are immutable; reuse them across polls and rows. */
const memoryFormatters = new Map<string, Intl.NumberFormat>();
function memoryFormatter(locale: string, maximumFractionDigits: number) {
  const key = `${locale}:${maximumFractionDigits}`;
  let formatter = memoryFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits });
    memoryFormatters.set(key, formatter);
  }
  return formatter;
}

function formatMemory(bytes: number, locale: string): string {
  const mb = bytes / 1024 / 1024;
  if (mb >= 1024) return `${memoryFormatter(locale, 1).format(mb / 1024)} GB`;
  if (mb < 1) return "<1 MB";
  return `${memoryFormatter(locale, 0).format(mb)} MB`;
}
