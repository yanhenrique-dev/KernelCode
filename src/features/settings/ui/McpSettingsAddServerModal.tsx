import { useMemo, useState, type FormEvent } from "react";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
  modalInput,
} from "../../../shared/ui/Modal";
import { useLocale } from "../../../shared/lib/locale";
import {
  projectConfigNeedsSecretWarning,
  PROVIDER_LABEL,
  SCOPES,
  type Scope,
} from "./McpSettingsFormat";
import { McpSettingsPicker } from "./McpSettingsPicker";

export function McpSettingsAddServerModal({
  onAdd,
  onClose,
  onAdded,
}: {
  onAdd: (input: {
    scope: Scope;
    name: string;
    config: string;
  }) => Promise<void>;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [scope, setScope] = useState<Scope>(SCOPES[0]);
  const [name, setName] = useState("");
  const [config, setConfig] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const secretWarning = useMemo(
    () => projectConfigNeedsSecretWarning(scope, config),
    [scope, config],
  );

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const parsed: unknown = JSON.parse(config);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(t("settings.mcp.problem.object"));
      }
      setBusy(true);
      setError("");
      await onAdd({
        scope,
        name: name.trim(),
        config,
      });
      await onAdded();
      onClose();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("settings.mcp.add_title")}
      description={t("settings.mcp.add_description")}
      onClose={onClose}
    >
      <form onSubmit={(event) => void add(event)} className="flex flex-col">
        <ModalBody>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <span className="text-xs text-content/65">
                {t("shell.filters.provider")}
              </span>
              <div className="mt-1 flex h-8 w-full items-center gap-2 rounded-md border border-content/10 bg-content/5 px-2 text-left text-[12px] text-content">
                <HarnessIcon harness="opencode" className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate">
                  {t("settings.mcp.add_provider_value", {
                    label: PROVIDER_LABEL,
                  })}
                </span>
              </div>
            </div>
            <McpSettingsPicker
              label={t("settings.mcp.add_scope")}
              value={scope}
              options={SCOPES.map((option) => ({
                value: option,
                label: t(
                  option === "project"
                    ? "settings.mcp.scope.project"
                    : "settings.mcp.scope.user",
                ),
              }))}
              onChange={setScope}
            />
          </div>
          <label className="block text-xs text-content/65">
            {t("settings.mcp.add_name")}{" "}
            <span className="text-content/40">
              {t("settings.mcp.add_name_hint")}
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${modalInput} mt-1 w-full`}
              placeholder={t("settings.mcp.add_name_placeholder")}
            />
          </label>
          <label className="block text-xs text-content/65">
            {t("settings.mcp.add_config")}
            <textarea
              required
              value={config}
              onChange={(event) => setConfig(event.target.value)}
              rows={7}
              spellCheck={false}
              className="mt-1 block w-full rounded-md border border-content/10 bg-background-base px-2 py-1.5 font-mono text-xs text-content outline-none focus:border-content/25"
              placeholder={t("settings.mcp.add_placeholder")}
            />
          </label>
          {secretWarning ? (
            <p
              role="status"
              className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
            >
              {t("settings.mcp.project_secret_warning")}
            </p>
          ) : null}
          <p className="text-xs text-content/45">
            {t("settings.mcp.add_hint")}
          </p>
          {error ? <ModalError>{error}</ModalError> : null}
        </ModalBody>
        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className={modalButtonGhost}
          >
            {t("settings.worktrees.cancel")}
          </button>
          <button type="submit" disabled={busy} className={modalButtonPrimary}>
            {busy ? t("settings.mcp.add_busy") : t("settings.mcp.add_submit")}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
