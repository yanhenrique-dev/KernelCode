import type { RefObject } from "react";
import { ChevronDown, CircleAlert, Loader } from "../../../shared/ui/icons";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import {
  sessionDisplayTitle,
  type Session,
} from "../../sessions/model/session";
import { stopResourceTool } from "./resourcePressureApi";
import { formatMemory, groupProcesses } from "./resourcePressureView";
import type { OwnedProcess, StopWork } from "./resourcePressureTypes";

type Props = {
  processes: OwnedProcess[];
  sessions: RefObject<Session[]>;
  stopping?: string;
  stopWork: StopWork;
  onStopAgent: (id: string) => void | Promise<unknown>;
  onStopSession: (id: string) => void | Promise<unknown>;
};

/** Sessions own the process rows; a process can stop without its session. */
export function ResourcePressureProcessList({
  processes,
  sessions,
  stopping,
  stopWork,
  onStopAgent,
  onStopSession,
}: Props) {
  const { locale, t } = useLocale();
  const intlLocale = getIntlLocale(locale);
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const sessionFor = (id: string) =>
    sessions.current.find((session) => session.id === id);
  const titleFor = (id: string) => {
    const session = sessionFor(id);
    return session
      ? sessionDisplayTitle(session.title, session.harness, t)
      : t("notice.resource.background_work");
  };
  const groups = groupProcesses(processes);
  return (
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
          const memory = rows.reduce((sum, row) => sum + row.memoryBytes, 0);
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
                    <CircleAlert className="size-3.5" aria-hidden="true" />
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
                      void stopWork(`session:${id}`, () => onStopSession(id))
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
                  ·{" "}
                  {t("notice.resource.usage_memory", {
                    memory: formatMemory(memory, intlLocale),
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
                          {formatMemory(process.memoryBytes, intlLocale)} · PID{" "}
                          {process.pid}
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
                        disabled={!!stopping || (process.agent && !session)}
                        className="shrink-0 rounded px-1.5 py-1 text-[11px] text-content/50 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40 dark:hover:text-red-400"
                        onClick={() =>
                          void stopWork(process.identity, () =>
                            process.agent
                              ? onStopAgent(id)
                              : stopResourceTool(process.pid, process.identity),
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
  );
}
