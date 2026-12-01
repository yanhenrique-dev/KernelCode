import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { RefreshCw, Search } from "../../../shared/ui/icons";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import { CreateSkillForm } from "./SkillPicker";
import { SkillsPageRow } from "./SkillsPageRow";
import type { SkillsPageActions } from "./SkillsPageActions";

/** The scrollable catalog: filters, Add skill, load/error states and rows. */
export function SkillsPageCatalog({
  header,
  cwd,
  skills,
  error,
  disabledPaths,
  filterInput,
  previewId,
  previewOpen,
  previewSkillPath,
  onRefresh,
  onPreview,
  registerPreviewButton,
  actions,
}: {
  header?: ReactNode;
  cwd: string;
  skills: DiscoveredSkill[] | null;
  error: string | null;
  disabledPaths: readonly string[];
  filterInput: RefObject<HTMLInputElement | null>;
  previewId: string;
  previewOpen: boolean;
  previewSkillPath?: string;
  onRefresh: () => void;
  onPreview: (skill: DiscoveredSkill, trigger: "name" | "icon") => void;
  registerPreviewButton: (
    key: string,
  ) => (button: HTMLButtonElement | null) => void;
  actions: SkillsPageActions;
}) {
  const { t } = useLocale();
  const addSkillButton = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      (skills ?? []).filter(
        (skill) =>
          !needle ||
          skill.name.toLowerCase().includes(needle) ||
          skill.description.toLowerCase().includes(needle) ||
          skill.source.toLowerCase().includes(needle) ||
          skill.path.toLowerCase().includes(needle),
      ),
    [needle, skills],
  );

  return (
    <div
      className={`mx-auto w-full max-w-5xl py-8 ${previewOpen ? "px-4" : "px-8"}`}
    >
      {header}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="shrink-0 text-[12px] text-content/40 tabular-nums">
            {skills == null
              ? "…"
              : filtered.length === 1
                ? t("settings.skills.hub.catalog.skills_count.one")
                : t("settings.skills.hub.catalog.skills_count.other", {
                    count: filtered.length,
                  })}
          </span>
          <label className="flex h-7 w-52 min-w-0 flex-1 items-center gap-2 rounded-md border border-content/10 px-2 text-content/45 focus-within:border-content/20">
            <Search
              className="size-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              ref={filterInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("settings.skills.filter")}
              aria-label={t("settings.skills.filter_aria")}
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
            />
          </label>
          <button
            type="button"
            aria-label={t("settings.skills.filter_refresh")}
            title={t("settings.skills.filter_refresh_title")}
            disabled={skills === null && !error}
            onClick={onRefresh}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
          >
            <RefreshCw
              className="size-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={
              actions.adding
                ? t("settings.skills.form.close")
                : t("settings.skills.add_skill")
            }
            ref={addSkillButton}
            disabled={actions.busy}
            className="rounded-md border border-content/10 px-2.5 py-1 text-[12px] text-content/70 hover:bg-content/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40"
            onClick={actions.toggleAdding}
            title={t("settings.skills.form.hint")}
          >
            {actions.adding
              ? t("settings.common.close")
              : t("settings.skills.add_skill")}
          </button>
        </div>
      </div>

      {actions.adding ? (
        <div className="mb-4 overflow-hidden rounded-lg border border-content/10 bg-content/[0.03]">
          <CreateSkillForm
            key={cwd}
            query={query}
            cwd={cwd}
            monospace={false}
            error={actions.createError}
            busy={actions.busy}
            onCancel={() => {
              actions.cancelAdding();
              addSkillButton.current?.focus();
            }}
            onCreate={actions.onCreate}
          />
        </div>
      ) : null}

      {actions.actionError ? (
        <p role="alert" className="pb-3 text-[12px] text-red-400">
          {actions.actionError}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-[12px] text-red-400">
          {error}
        </p>
      ) : skills == null ? (
        <p className="text-[12px] text-content/45">
          {t("settings.skills.loading")}
        </p>
      ) : (
        <div
          role={filtered.length === 0 ? undefined : "list"}
          className="overflow-hidden rounded-lg border border-content/10"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-3 text-[12px] text-content/45">
              {skills.length === 0
                ? t("settings.skills.empty_new")
                : t("settings.skills.hub.local.empty_nomatch")}
            </p>
          ) : (
            filtered.map((skill) => {
              const disabled = disabledPaths.includes(skill.path);
              return (
                <SkillsPageRow
                  key={skill.path}
                  skill={skill}
                  disabled={disabled}
                  selected={previewSkillPath === skill.path}
                  previewOpen={previewOpen}
                  previewId={previewId}
                  registerPreviewButton={registerPreviewButton}
                  onPreview={onPreview}
                  onToggle={actions.onToggle}
                  onCopyPath={actions.onCopyPath}
                  onReveal={actions.onReveal}
                />
              );
            })
          )}
        </div>
      )}

      <p className="pt-3 text-[12px] leading-5 text-content/40">
        {t("settings.skills.hidden_note_a")}{" "}
        <code className="rounded bg-content/[0.06] px-1 py-0.5 font-mono text-[11px] text-content/55">
          .agents/skills
        </code>
        {t("settings.skills.hidden_note_b")}{" "}
        <code className="rounded bg-content/[0.06] px-1 py-0.5 font-mono text-[11px] text-content/55">
          ~/.agents/skills
        </code>
        {t("settings.skills.hidden_note_c")}
      </p>
    </div>
  );
}
