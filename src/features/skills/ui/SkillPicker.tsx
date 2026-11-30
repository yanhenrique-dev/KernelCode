import { Plus } from "../../../shared/ui/icons";
import { builtinCommandDescription } from "../../skills/model/builtinDescriptions";
import { useLocale, type Translate } from "../../../shared/lib/locale";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { isLocalProject } from "../../projects/model/recents";
import {
  isValidSkillName,
  slugSkillName,
  type Skill,
} from "../model/skills";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";

type Props = {
  skills: Skill[];
  query: string;
  active: number;
  creating: boolean;
  cwd: string;
  compact?: boolean;
  showCreate?: boolean;
  error?: string | null;
  busy?: boolean;
  onActive: (index: number) => void;
  onPick: (skill: Skill) => void;
  onStartCreate: () => void;
  onCancelCreate: () => void;
  onCreate: (name: string, scope: "project" | "user") => void;
};

export function SkillPicker({
  skills,
  query,
  active,
  creating,
  cwd,
  compact = false,
  showCreate = true,
  error,
  busy,
  onActive,
  onPick,
  onStartCreate,
  onCancelCreate,
  onCreate,
}: Props) {
  const { t } = useLocale();
  return (
    <div
      data-skill-picker
      className={
        compact
          ? "overflow-hidden"
          : "overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl"
      }
    >
      {creating ? (
        <CreateSkillForm
          query={query}
          cwd={cwd}
          error={error}
          busy={busy}
          onCancel={onCancelCreate}
          onCreate={onCreate}
        />
      ) : (
        <>
          <SkillList
            skills={skills}
            query={query}
            active={active}
            compact={compact}
            onActive={onActive}
            onPick={onPick}
          />
          {showCreate ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onStartCreate}
              className="flex w-full items-center gap-2 border-t border-stroke px-2.5 py-2 text-left text-[12px] text-content/70 hover:bg-content/10 hover:text-content"
            >
              <Plus
                className="size-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("settings.skills.form.new")}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

function SkillList({
  skills,
  query,
  active,
  compact,
  onActive,
  onPick,
}: {
  skills: Skill[];
  query: string;
  active: number;
  compact?: boolean;
  onActive: (index: number) => void;
  onPick: (skill: Skill) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (skills.length === 0) {
    return (
      <p className="px-3 py-2.5 text-[12px] text-content/50">
        {query.trim() ? t("picker.skills.empty_search") : t("picker.skills.empty")}
      </p>
    );
  }

  return (
    <div
      ref={lockOverscroll}
      role="listbox"
      aria-label={t("picker.skills.title")}
      className={`${compact ? "max-h-48" : "max-h-[min(240px,40vh)]"} overflow-y-auto overscroll-none px-1 py-1`}
    >
      <SlidingMenuList
        activeKey={active >= 0 ? String(active) : null}
        onActive={(index) => onActive(index)}
      >
        {skills.map((skill, index) => {
          const highlighted = index === active;
          return (
            <button
              key={`${skill.kind}:${skill.source}:${skill.invocation}`}
              ref={highlighted ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={highlighted}
              data-menu-row={index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(skill)}
              className={`relative z-10 flex w-full rounded-md px-2 text-left text-content ${
                compact ? "h-8 items-center" : "flex-col gap-0.5 py-1.5"
              }`}
            >
              <span className="flex min-w-0 w-full items-baseline gap-2">
                <span className="truncate text-[13px]">
                  /{skill.invocation}
                </span>
                <span className="shrink-0 text-[10px] uppercase tracking-wide text-content/40">
                  {scopeLabel(skill, t)}
                </span>
              </span>
              {!compact && skill.description ? (
                <span className="line-clamp-2 text-[11px] leading-4 text-content/50">
                  {builtinCommandDescription(
                    skill.invocation,
                    skill.description,
                    t,
                  )}
                </span>
              ) : null}
              {!compact &&
              skill.kind === "native" &&
              (skill.inputHint || skill.subcommands?.length) ? (
                <span className="line-clamp-2 text-[11px] text-content/40">
                  {skill.inputHint ||
                    skill.subcommands
                      ?.map((sub) => sub.usage || sub.name)
                      .join(" · ")}
                </span>
              ) : null}
            </button>
          );
        })}
      </SlidingMenuList>
    </div>
  );
}

/** Shared starter-skill form for the composer picker and Settings. */
export function CreateSkillForm({
  query,
  cwd,
  monospace = true,
  error,
  busy,
  onCancel,
  onCreate,
}: {
  query: string;
  cwd: string;
  monospace?: boolean;
  error?: string | null;
  busy?: boolean;
  onCancel: () => void;
  onCreate: (name: string, scope: "project" | "user") => void;
}): ReactNode {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const project = isLocalProject(cwd);
  const [name, setName] = useState(() => slugSkillName(query));
  const [scope, setScope] = useState<"project" | "user">(
    project ? "project" : "user",
  );

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const slug = slugSkillName(name);
  const valid = isValidSkillName(slug);
  const nameHint =
    !name.trim() || valid ? null : t("settings.skills.form.name_hint");
  const feedback = error ?? nameHint;
  const feedbackId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    onCreate(slug, project ? scope : "user");
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onCancel();
      }}
      className="px-2.5 py-2"
    >
      <p className="mb-2 text-[11px] text-content/50">
        {t("settings.skills.form.hint")}
      </p>
      <input
        ref={input}
        value={name}
        spellCheck={false}
        placeholder="skill-name"
        aria-label={t("settings.skills.form.name_label")}
        aria-describedby={feedback ? feedbackId : undefined}
        aria-invalid={feedback ? true : undefined}
        disabled={busy}
        onChange={(e) => setName(e.target.value)}
        className={`mb-2 w-full rounded-md bg-content/10 px-2 py-1.5 text-[13px] text-content outline-none placeholder:text-content/40 ${monospace ? "font-mono" : "font-sans"}`}
      />
      <div className="mb-2 flex gap-1">
        <ScopeButton
          label={t("settings.skills.scope.project")}
          hint=".agents/skills"
          monospace={monospace}
          selected={scope === "project"}
          disabled={!project || busy}
          onClick={() => setScope("project")}
        />
        <ScopeButton
          label={t("settings.skills.scope.personal")}
          hint="~/.agents/skills"
          monospace={monospace}
          selected={scope === "user"}
          disabled={busy}
          onClick={() => setScope("user")}
        />
      </div>
      {error ? (
        <p
          id={feedbackId}
          role="alert"
          className="mb-2 text-[12px] text-content/70"
        >
          {error}
        </p>
      ) : nameHint ? (
        <p id={feedbackId} className="mb-2 text-[12px] text-content/50">
          {nameHint}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-md px-2 py-1 text-[12px] text-content/50 hover:bg-content/10 hover:text-content"
        >
          {t("settings.skills.form.cancel")}
        </button>
        <button
          type="submit"
          disabled={!valid || busy}
          className="rounded-md bg-content/20 px-2 py-1 text-[12px] text-content disabled:opacity-40"
        >
          {busy ? t("settings.skills.form.creating") : t("settings.skills.form.create")}
        </button>
      </div>
    </form>
  );
}

function ScopeButton({
  label,
  hint,
  monospace,
  selected,
  disabled,
  onClick,
}: {
  label: string;
  hint: string;
  monospace: boolean;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-w-0 flex-1 flex-col rounded-md px-2 py-1.5 text-left ${
        selected
          ? "bg-selection-emphasis text-content"
          : "bg-selection text-content/70"
      } disabled:opacity-40`}
    >
      <span className="text-[12px]">{label}</span>
      <span
        className={`truncate text-[10px] text-content/40 ${monospace ? "font-mono" : "font-sans"}`}
      >
        {hint}
      </span>
    </button>
  );
}

function scopeLabel(skill: Skill, t: Translate): string {
  if (skill.kind === "native") {
    return skill.origin ? `${skill.source} · ${skill.origin}` : skill.source;
  }
  if (skill.kind === "builtin") return "kernelcode";
  if (skill.scope === "user") return t("settings.skills.scope.personal");
  if (skill.source !== "agents" && skill.source !== "kernelcode") return skill.source;
  return t("settings.skills.scope.project");
}
