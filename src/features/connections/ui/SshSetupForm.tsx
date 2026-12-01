import { useLocale } from "../../../shared/lib/locale";
import {
  CONNECTIONS_BUTTON,
  CONNECTIONS_INPUT,
} from "./connectionsSettingsStyles";

type Props = {
  busy: boolean;
  target: string;
  name: string;
  port: string;
  onTargetChange: (value: string) => void;
  onNameChange: (value: string) => void;
  onPortChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
};

/** Collects the SSH target and starts the native pairing job. */
export function SshSetupForm({
  busy,
  target,
  name,
  port,
  onTargetChange,
  onNameChange,
  onPortChange,
  onCancel,
  onSubmit,
}: Props) {
  const { t } = useLocale();
  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-stroke p-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-[14px] font-medium">{t("conn.ssh_title")}</h3>
        <span className="rounded bg-selection px-2 py-1 text-[11px] text-content/60">
          SSH
        </span>
      </div>
      <label className="flex flex-col gap-1.5 text-[12px] text-content/65">
        {t("conn.ssh_address")}
        <input
          autoFocus
          required
          disabled={busy}
          className={CONNECTIONS_INPUT}
          value={target}
          onChange={(event) => onTargetChange(event.target.value)}
          placeholder={t("conn.ssh_address_ph")}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[12px] text-content/65">
        {t("conn.name_label")}{" "}
        <span className="sr-only">{t("conn.optional")}</span>
        <input
          disabled={busy}
          className={CONNECTIONS_INPUT}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder={t("conn.name_ph")}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
      </label>
      <details className="text-[12px] text-content/50">
        <summary className="cursor-pointer">{t("conn.advanced")}</summary>
        <label className="mt-3 flex max-w-40 flex-col gap-1.5">
          {t("conn.ssh_port_label")}
          <input
            disabled={busy}
            type="number"
            min={1}
            max={65535}
            className={CONNECTIONS_INPUT}
            value={port}
            onChange={(event) => onPortChange(event.target.value)}
            placeholder={t("conn.port_ph")}
          />
        </label>
      </details>
      <p className="text-[12px] leading-relaxed text-content/45">
        {t("conn.ssh_desc1")}
      </p>
      <p className="text-[12px] leading-relaxed text-content/45">
        {t("conn.linux_desc_a")}
        <code className="rounded bg-content/10 px-1">loginctl enable-linger</code>
        {t("conn.linux_desc_b")}
      </p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          className="px-3 py-2 text-[13px] text-content/50"
          onClick={onCancel}
        >
          {t("settings.common.cancel")}
        </button>
        <button
          className={CONNECTIONS_BUTTON}
          disabled={busy || !target.trim()}
        >
          {busy ? t("conn.connecting") : t("conn.connect")}
        </button>
      </div>
    </form>
  );
}
