import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  File,
  FolderOpen,
  RefreshCw,
  Shield,
  Trash2,
} from "../../../shared/ui/icons";
import { revealPath } from "../../../platform/tauri/fs";
import {
  listHarnessConfig,
  listHarnessSavedPermissions,
  removeHarnessSavedPermission,
} from "../../../integrations/harness/core/registry";
import type { SavedPermission } from "../../../integrations/harness/core/types";
import {
  policyDocumentsFromConfigEntries,
  type PolicyDocument,
} from "../../../integrations/harness/providers/opencode/opencodePolicies";
import { errorMessage } from "./formatError";

function documentName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}): ReactNode {
  return (
    <div className="rounded-xl border border-dashed border-content/10 px-4 py-6 text-center">
      <Shield aria-hidden className="mx-auto size-5 text-content/20" />
      <p className="mt-2 text-[13px] font-medium text-content">{title}</p>
      <p className="mx-auto mt-1 max-w-[34rem] text-xs leading-5 text-content/45">
        {description}
      </p>
    </div>
  );
}

/**
 * The permission rules OpenCode stores for "Always allow" answers. They live
 * on the OpenCode service, so this list is the service's own. Workspace
 * policies come from the config documents and stay read-only.
 */
export function PermissionsPage({ cwd }: { cwd: string }): ReactNode {
  const { t } = useLocale();
  const [rules, setRules] = useState<SavedPermission[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [policies, setPolicies] = useState<PolicyDocument[] | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [policyActionError, setPolicyActionError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    setRules(null);
    setError(null);
    setPolicies(null);
    setPolicyError(null);
    setPolicyActionError(null);
    listHarnessSavedPermissions("opencode", { cwd })
      .then((list) => {
        if (cancelled) return;
        setRules(list);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(errorMessage(cause));
      });
    listHarnessConfig("opencode", { cwd })
      .then((entries) => {
        if (cancelled) return;
        setPolicies(policyDocumentsFromConfigEntries(entries));
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setPolicyError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, reload]);

  const remove = useCallback(
    async (rule: SavedPermission) => {
      setBusyId(rule.id);
      setError(null);
      try {
        await removeHarnessSavedPermission("opencode", { cwd, id: rule.id });
        setRules((current) =>
          (current ?? []).filter((item) => item.id !== rule.id),
        );
      } catch (cause: unknown) {
        setError(errorMessage(cause));
      } finally {
        setBusyId(null);
      }
    },
    [cwd],
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Shield aria-hidden className="size-4 text-content/60" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold text-content">
                {t("settings.permissions.saved.title")}
              </h2>
            </div>
            <p className="mt-1 max-w-[52rem] text-xs text-content/55">
              {t("settings.permissions.hint")}
            </p>
          </div>
          <button
            type="button"
            disabled={rules === null && !error}
            className="flex items-center gap-1.5 rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-50"
            onClick={() => setReload((value) => value + 1)}
          >
            <RefreshCw aria-hidden className="size-3.5" strokeWidth={1.75} />
            {t("settings.permissions.refresh")}
          </button>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
          >
            {t("settings.permissions.error", { detail: error })}
          </p>
        ) : null}
        {rules === null && !error ? (
          <p role="status" className="text-[12px] text-content/50">
            {t("settings.permissions.loading")}
          </p>
        ) : null}
        {rules && rules.length === 0 ? (
          <EmptyState
            title={t("settings.permissions.empty_title")}
            description={t("settings.permissions.empty")}
          />
        ) : null}
        {rules && rules.length > 0 ? (
          <ul className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="flex items-center gap-3 border-b border-content/5 px-4 py-3 last:border-b-0"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.05] ring-1 ring-inset ring-content/[0.06]">
                  <Shield aria-hidden className="size-3.5" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[12px] font-medium text-content">
                    {rule.action}
                  </p>
                  <p
                    className="mt-0.5 truncate font-mono text-[11px] text-content/45"
                    title={rule.resource}
                  >
                    {rule.resource}
                  </p>
                </div>
                <button
                  type="button"
                  title={t("settings.permissions.remove")}
                  aria-label={t("settings.permissions.remove_rule_aria", {
                    action: rule.action,
                    resource: rule.resource,
                  })}
                  className="flex items-center gap-1.5 rounded-md border border-stroke px-2.5 py-1 text-[11px] text-content/70 hover:bg-content/5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-50"
                  disabled={busyId === rule.id}
                  onClick={() => void remove(rule)}
                >
                  <Trash2 aria-hidden className="size-3.5" strokeWidth={1.75} />
                  {t("settings.permissions.remove")}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-3 border-t border-content/10 pt-5">
        <div>
          <div className="flex items-center gap-2">
            <Shield aria-hidden className="size-4 text-content/60" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-content">
              {t("settings.permissions.policies.title")}
            </h2>
          </div>
          <p className="mt-1 max-w-[52rem] text-xs text-content/55">
            {t("settings.permissions.policies.hint")}
          </p>
        </div>

        {policyError ? (
          <p
            role="alert"
            className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
          >
            {t("settings.permissions.policies.error", { detail: policyError })}
          </p>
        ) : null}
        {policyActionError ? (
          <p
            role="alert"
            className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
          >
            {t("settings.permissions.policies.reveal_error", {
              detail: policyActionError,
            })}
          </p>
        ) : null}
        {policies === null && !policyError ? (
          <p role="status" className="text-[12px] text-content/50">
            {t("settings.permissions.policies.loading")}
          </p>
        ) : null}
        {policies && policies.length === 0 ? (
          <EmptyState
            title={t("settings.permissions.policies.empty_title")}
            description={t("settings.permissions.policies.empty")}
          />
        ) : null}
        {policies && policies.length > 0 ? (
          <div className="flex flex-col gap-3">
            {policies.map((doc) => (
              <div
                key={doc.path}
                className="overflow-hidden rounded-xl border border-content/10 bg-content/3"
              >
                <div className="flex items-center gap-2 border-b border-content/5 bg-content/[0.03] px-4 py-2">
                  <File aria-hidden className="size-3.5 shrink-0 text-content/40" />
                  <span
                    className="min-w-0 flex-1 truncate text-[11px] font-medium text-content/60"
                    title={doc.path}
                  >
                    {documentName(doc.path)}
                  </span>
                  <button
                    type="button"
                    aria-label={t("settings.permissions.policies.reveal", {
                      file: documentName(doc.path),
                    })}
                    title={t("settings.permissions.policies.reveal", {
                      file: documentName(doc.path),
                    })}
                    onClick={() => {
                      setPolicyActionError(null);
                      void revealPath(doc.path).catch((cause: unknown) =>
                        setPolicyActionError(errorMessage(cause)),
                      );
                    }}
                    className="grid size-5 shrink-0 place-items-center rounded text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                  >
                    <FolderOpen aria-hidden className="size-3" strokeWidth={1.75} />
                  </button>
                  <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-content/30">
                    {t("settings.permissions.policies.read_only")}
                  </span>
                </div>
                {doc.statements.map((statement, index) => (
                  <div
                    key={`${statement.action}:${statement.resource}:${statement.effect}:${index}`}
                    className="flex items-center gap-3 border-b border-content/5 px-4 py-2.5 text-[12px] last:border-b-0"
                  >
                    <span
                      className={`w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide ${
                        statement.effect === "allow"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-red-500/15 text-red-400"
                      }`}
                    >
                      {t(
                        statement.effect === "allow"
                          ? "settings.permissions.policies.allow"
                          : "settings.permissions.policies.deny",
                      )}
                    </span>
                    <span className="w-36 shrink-0 truncate font-mono text-[11px] text-content/70">
                      {statement.action}
                    </span>
                    <span
                      className="min-w-0 flex-1 truncate font-mono text-[11px] text-content"
                      title={statement.resource}
                    >
                      {statement.resource}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
