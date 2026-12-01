import type { RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Loader } from "../../../shared/ui/icons";
import type { SshSetup } from "../model/protocol";
import {
  CONNECTIONS_BUTTON,
  CONNECTIONS_INPUT,
} from "./connectionsSettingsStyles";

type Props = {
  job?: SshSetup;
  answer: string;
  answering: boolean;
  progressRef: RefObject<HTMLDivElement | null>;
  onAnswerChange: (value: string) => void;
  onRespond: (value: string) => void;
  onCancel: () => void;
};

/** Live native setup progress, including the host prompt that needs an answer. */
export function SshSetupProgress({
  job,
  answer,
  answering,
  progressRef,
  onAnswerChange,
  onRespond,
  onCancel,
}: Props) {
  const { t } = useLocale();
  const prompt = job?.prompt;
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-stroke p-5"
      role="status"
      aria-busy="true"
      ref={progressRef}
    >
      <div className="flex items-center gap-2 text-[13px]">
        <Loader className="size-4 animate-spin" aria-hidden />
        {job?.message ?? t("conn.starting")}
      </div>
      {prompt && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            onRespond(prompt.confirm ? "yes" : answer);
          }}
        >
          <p className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-content/70">
            {prompt.message}
          </p>
          {!prompt.confirm && (
            <input
              key={prompt.id}
              autoFocus
              type="password"
              aria-label={t("conn.password_aria")}
              autoComplete="current-password"
              disabled={answering}
              className={CONNECTIONS_INPUT}
              value={answer}
              onChange={(event) => onAnswerChange(event.target.value)}
            />
          )}
          <div className="flex gap-2">
            <button className={CONNECTIONS_BUTTON} disabled={answering}>
              {prompt.confirm ? t("conn.trust_continue") : t("conn.continue_")}
            </button>
            {prompt.confirm && (
              <button
                type="button"
                className={CONNECTIONS_BUTTON}
                disabled={answering}
                onClick={() => onRespond("no")}
              >
                {t("conn.reject")}
              </button>
            )}
          </div>
        </form>
      )}
      <button
        type="button"
        className="self-start text-[12px] text-content/50 hover:text-content"
        onClick={onCancel}
      >
        {t("conn.cancel_connection")}
      </button>
    </div>
  );
}
