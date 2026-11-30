import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  ExternalLink,
  FolderOpen,
  Pencil,
  RefreshCw,
} from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { revealPath } from "../../../platform/tauri/fs";
import {
  inspectHarnessBinary,
  type HarnessBinaryInspection,
} from "../../../integrations/harness/core/child";
import {
  isNewerThanTestedOpenCode,
  LAST_TESTED_OPENCODE_VERSION,
  parseOpenCodeVersion,
} from "../../../integrations/harness/providers/opencode/opencodeProtocol";
import {
  inspectOpenCodeService,
  type OpenCodeServiceStatus,
} from "../../../integrations/harness/providers/opencode/opencodeService";
import { HARNESS_TITLE } from "../../sessions/model/session";
import {
  loadProviderBinaryPath,
  providerBinaryPathChangePending,
  saveProviderBinaryPath,
  type ConfigurableBinaryProvider,
} from "../../providers/data/providerBinaryPaths";
import { binaryInspectionError } from "./binaryInspection";
import { errorMessage } from "./formatError";

export function ProviderBinaryControl({
  provider,
}: {
  provider: ConfigurableBinaryProvider;
}) {
  const { t } = useLocale();
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(
    () => loadProviderBinaryPath(provider) ?? "",
  );
  const [overridden, setOverridden] = useState(() =>
    Boolean(loadProviderBinaryPath(provider)),
  );
  const [inspection, setInspection] = useState<
    HarnessBinaryInspection & { overridden: boolean }
  >();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [service, setService] = useState<OpenCodeServiceStatus | null>(null);
  const [serviceWorking, setServiceWorking] = useState(false);

  const inspect = useCallback(
    async (binaryPath?: string | null) => {
      setWorking(true);
      setInspection(undefined);
      setError(null);
      setRevealError(null);
      try {
        const next = await inspectHarnessBinary(provider, binaryPath);
        setInspection({
          ...next,
          overridden: Boolean(binaryPath?.trim()),
        });
        setError(binaryInspectionError(provider, next, t));
        return next;
      } catch (cause) {
        const message = errorMessage(cause);
        setError(message);
        return null;
      } finally {
        setWorking(false);
      }
    },
    [provider, t],
  );

  useEffect(() => {
    if (editing) editInput.current?.focus();
  }, [editing]);

  const binaryPath = inspection?.path;
  useEffect(() => {
    if (!open || provider !== "opencode" || !binaryPath) return;
    let cancelled = false;
    setServiceWorking(true);
    inspectOpenCodeService(binaryPath)
      .then((status) => {
        if (!cancelled) setService(status);
      })
      .catch(() => {
        if (!cancelled) setService(null);
      })
      .finally(() => {
        if (!cancelled) setServiceWorking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, provider, binaryPath]);

  const dismiss = (restoreFocus = false) => {
    setOpen(false);
    setEditing(false);
    if (restoreFocus) queueMicrotask(() => trigger.current?.focus());
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    const value = draft.trim();
    if (!value) {
      await autoDetect();
      return;
    }
    const next = await inspect(value);
    if (!next) return;
    const validationError = binaryInspectionError(provider, next, t);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!saveProviderBinaryPath(provider, value)) {
      setInspection(undefined);
      setError(t("settings.providers.binary_ui.save_failed"));
      return;
    }
    setOverridden(true);
    dismiss(true);
  };

  const autoDetect = async () => {
    if (working) return;
    const next = await inspect(null);
    if (!next || binaryInspectionError(provider, next, t)) return;
    if (!saveProviderBinaryPath(provider, null)) {
      setInspection(undefined);
      setError(t("settings.providers.binary_ui.save_failed"));
      return;
    }
    setDraft("");
    setOverridden(false);
    dismiss(true);
  };

  const title = HARNESS_TITLE[provider];
  const restartRequired = providerBinaryPathChangePending(provider);
  // The running service is the thing the app talks to; the CLI can be newer
  // than the daemon that is still serving this window.
  const inspectedVersion = parseOpenCodeVersion(
    (provider === "opencode" ? service?.version : undefined) ??
      inspection?.version ??
      "",
  );
  const testedVersion = LAST_TESTED_OPENCODE_VERSION;
  const newerThanTested =
    !error && inspectedVersion
      ? isNewerThanTestedOpenCode(inspectedVersion)
      : false;

  return (
    <span ref={root} className="inline-flex align-middle">
      <button
        ref={trigger}
        type="button"
        aria-label={
          restartRequired
            ? t("settings.providers.binary_ui.details_restart_aria", {
                provider: title,
              })
            : t("settings.providers.binary_ui.details_aria", {
                provider: title,
              })
        }
        aria-expanded={open}
        aria-controls={`${provider}-binary-popover`}
        aria-haspopup="dialog"
        title={`${t("settings.providers.binary_ui.path_title", {
          provider: title,
        })}${restartRequired ? t("settings.providers.binary_ui.restart_suffix") : ""}`}
        onClick={() => {
          if (!open && !inspection && !working && !error) {
            void inspect(loadProviderBinaryPath(provider));
          }
          setOpen((value) => !value);
          setEditing(false);
        }}
        className={`grid size-6 place-items-center rounded hover:bg-content/10 focus-visible:outline-2 focus-visible:outline-accent ${
          restartRequired
            ? "text-amber-300"
            : "text-content/35 hover:text-content"
        }`}
      >
        <FolderOpen aria-hidden className="size-3.5" strokeWidth={1.75} />
      </button>
      <Popover
        open={open}
        id={`${provider}-binary-popover`}
        role="dialog"
        aria-label={t("settings.providers.binary_ui.details", {
          provider: title,
        })}
        aria-busy={working}
        tabIndex={-1}
        anchor={root}
        side="bottom"
        align="start"
        width={440}
        className="p-3"
        autoFocus
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const focusable = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
            ),
          );
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (!first || !last) return;
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
        onDismiss={(reason) => dismiss(reason === "escape")}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] font-medium text-content">
            {title} CLI
          </span>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/50">
              {t("settings.providers.binary_ui.global_path")}
            </span>
            <span className="rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] text-content/50">
              {error
                ? t("settings.providers.binary_ui.needs_attention")
                : restartRequired
                  ? t("settings.providers.binary_ui.restart_required")
                  : overridden
                    ? t("settings.mcp.status.configured")
                    : t("settings.providers.binary_ui.auto_detected")}
            </span>
          </div>
        </div>
        {editing ? (
          <form className="mt-2" onSubmit={submit}>
            <label
              htmlFor={`${provider}-binary-path`}
              className="text-[11px] text-content/50"
            >
              {t("settings.providers.binary_ui.cli_path")}
            </label>
            <input
              id={`${provider}-binary-path`}
              ref={editInput}
              type="text"
              value={draft}
              placeholder={
                inspection?.path ??
                t("settings.providers.binary_ui.auto_path_placeholder")
              }
              disabled={working}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
              className="mt-1.5 h-8 w-full rounded-md border border-content/10 bg-content/[0.04] px-2 font-mono text-[11px] text-content outline-none placeholder:font-sans placeholder:text-content/35 focus:border-accent/45 disabled:opacity-50"
            />
            <p className="mt-1.5 text-[10px] text-content/40">
              {t("settings.providers.binary_ui.hint")}
            </p>
            {error ? (
              <span
                role="alert"
                className="mt-1.5 block text-[11px] text-red-400"
              >
                {error}
              </span>
            ) : null}
            <div className="mt-3 flex justify-end gap-2">
              <SecondaryButton
                disabled={working}
                onClick={() => {
                  setDraft(loadProviderBinaryPath(provider) ?? "");
                  setEditing(false);
                  queueMicrotask(() => trigger.current?.focus());
                }}
              >
                {t("settings.common.cancel")}
              </SecondaryButton>
              {overridden ? (
                <SecondaryButton
                  disabled={working}
                  onClick={() => void autoDetect()}
                >
                  {t("settings.providers.binary_ui.use_auto")}
                </SecondaryButton>
              ) : null}
              <SecondaryButton type="submit" disabled={working}>
                {t("settings.providers.binary_ui.save_path")}
              </SecondaryButton>
            </div>
          </form>
        ) : (
          <>
            <div className="mt-2 rounded-md border border-content/10 bg-content/[0.03] px-2.5 py-2">
              <span className="block max-h-12 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[10px] text-content/65">
                {inspection?.path ??
                  (error
                    ? t("settings.providers.binary_ui.unresolved")
                    : t("settings.providers.binary_ui.checking"))}
              </span>
              <span className="mt-1 block max-h-10 overflow-y-auto whitespace-pre-wrap break-words text-[10px] text-content/40">
                {inspection?.version ??
                  (error
                    ? t("settings.providers.binary_ui.retry_version")
                    : t("settings.providers.binary_ui.checking_version"))}
              </span>
              {newerThanTested ? (
                <span className="mt-1 block max-h-10 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-amber-300">
                  {t("providers.binary.newer_than_tested", {
                    version: inspectedVersion ?? "",
                    tested: testedVersion,
                  })}
                </span>
              ) : null}
              <span className="mt-1 block text-[10px] text-content/40">
                {t("settings.providers.binary_ui.last_tested", {
                  version: testedVersion,
                })}
              </span>
            </div>
            {provider === "opencode" ? (
              <div className="mt-1.5 rounded-md border border-content/10 bg-content/[0.03] px-2.5 py-2">
                <span className="block text-[10px] text-content/65">
                  {serviceWorking
                    ? t("settings.providers.binary_ui.service_checking")
                    : service?.running
                      ? t("settings.providers.binary_ui.service_running", {
                          url: service.url ?? "",
                        })
                      : service
                        ? t("settings.providers.binary_ui.service_stopped")
                        : t("settings.providers.binary_ui.service_unknown")}
                </span>
                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-content/40">
                  <span>
                    {t("settings.providers.binary_ui.service_health", {
                      health:
                        service?.health === "healthy"
                          ? t("settings.providers.binary_ui.health.healthy")
                          : service?.health === "unreachable"
                            ? t(
                                "settings.providers.binary_ui.health.unreachable",
                              )
                            : t("settings.providers.binary_ui.health.unknown"),
                    })}
                  </span>
                  {service?.version ? (
                    <span>
                      {t("settings.providers.binary_ui.server_version", {
                        version: service.version,
                      })}
                    </span>
                  ) : null}
                </span>
              </div>
            ) : null}
            {error ? (
              <span
                role="alert"
                title={error}
                className="mt-1.5 block max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-red-400"
              >
                {error}
              </span>
            ) : null}
            {revealError ? (
              <span
                role="alert"
                className="mt-1.5 block max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-red-400"
              >
                {t("settings.providers.binary_ui.reveal_failed", {
                  reason: revealError,
                })}
              </span>
            ) : null}
            <div className="mt-3 flex justify-end gap-2">
              {error ? (
                <SecondaryButton
                  disabled={working}
                  aria-label={t(
                    overridden
                      ? "settings.providers.binary_ui.retry_configured_aria"
                      : "settings.providers.binary_ui.retry_auto_aria",
                    { provider: title },
                  )}
                  onClick={() =>
                    void inspect(overridden ? draft.trim() || null : null)
                  }
                >
                  <RefreshCw aria-hidden className="size-3.5" strokeWidth={1.75} />
                  {overridden
                    ? t("settings.providers.binary_ui.retry_configured")
                    : t("settings.providers.binary_ui.retry_auto")}
                </SecondaryButton>
              ) : null}
              <SecondaryButton
                aria-label={t(
                  "settings.providers.binary_ui.open_location_aria",
                  {
                    provider: title,
                  },
                )}
                disabled={!inspection}
                onClick={() => {
                  if (inspection) {
                    void revealPath(inspection.path).catch((cause) => {
                      setRevealError(errorMessage(cause));
                    });
                  }
                }}
              >
                <ExternalLink aria-hidden className="size-3.5" strokeWidth={1.75} />
                {t("settings.providers.binary_ui.open_location")}
              </SecondaryButton>
              <SecondaryButton
                aria-label={t("settings.providers.binary_ui.edit_path_aria", {
                  provider: title,
                })}
                disabled={working}
                onClick={() => setEditing(true)}
              >
                <Pencil aria-hidden className="size-3.5" strokeWidth={1.75} />
                {t("settings.providers.binary_ui.edit_path")}
              </SecondaryButton>
            </div>
          </>
        )}
      </Popover>
    </span>
  );
}
