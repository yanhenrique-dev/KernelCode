import { useState, type ReactNode } from "react";
import { Check, ChevronRight, Minus } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import {
  questionOptionByValue,
  type SettledQuestion,
  type UserQuestion,
} from "../model/userQuestion";
import type { Block } from "../model/session";

/**
 * The questions a settled question call asked, with what was answered.
 * `inline` puts the capsule on the same line as the tool label instead of
 * stacking it underneath.
 */
export function settledQuestionBody(block: Block, inline = false): ReactNode {
  const meta = block.tool?.question;
  if (!meta) return null;
  const status = block.tool?.status;
  if (status !== "completed" && status !== "failed") return null;
  const rowTitle = (block.tool?.title ?? block.text ?? "").trim();
  return <SettledQuestionRows meta={meta} rowTitle={rowTitle} inline={inline} />;
}

function SettledQuestionRows({
  meta,
  rowTitle,
  inline,
}: {
  meta: SettledQuestion;
  rowTitle: string;
  inline: boolean;
}) {
  const { t } = useLocale();
  if (meta.outcome === "skipped") {
    return (
      <div className={inline ? "flex min-w-0" : "mt-1 flex min-w-0 px-2.5"}>
        <NeutralCapsule label={t("transcript.question.skipped")} />
      </div>
    );
  }
  if (meta.outcome === "unknown") {
    return meta.raw ? (
      <p
        className="mt-1.5 min-w-0 whitespace-pre-wrap break-words px-2.5 text-[12px] leading-5 text-content/60"
        title={meta.raw}
      >
        {meta.raw}
      </p>
    ) : null;
  }
  if (!inline) return <SettledAnswerCard meta={meta} />;
  return <SettledAnswerChoices meta={meta} rowTitle={rowTitle} inline />;
}

/**
 * A settled question as a card in the transcript: one line per question, the
 * chosen options below it, and the disclosure for the rest of the options.
 */
function SettledAnswerCard({ meta }: { meta: SettledQuestion }) {
  const { t } = useLocale();
  const rows = meta.questions.map((question) => ({
    question,
    values: meta.answers?.[question.id] ?? [],
  }));
  const answered = rows.filter((row) => row.values.length > 0).length;
  return (
    <div className="mt-2 min-w-0 rounded-lg border border-content/10 bg-content/[0.03] px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-[0.06em] text-content/35">
        <span>{t("transcript.question.answers")}</span>
        {rows.length > 1 ? (
          <span className="font-mono text-[10px] tabular-nums tracking-normal text-content/30">
            {answered}/{rows.length}
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        {rows.length > 0
          ? rows.map(({ question, values }) => (
              <div key={question.id} className="flex min-w-0 flex-col gap-1">
                <span
                  className="min-w-0 truncate text-[12px] leading-4 text-content/70"
                  title={question.prompt}
                >
                  {question.prompt}
                </span>
                {values.length > 0 ? (
                  <AnswerCapsule question={question} values={values} />
                ) : (
                  <NeutralCapsule label={t("transcript.question.skipped")} />
                )}
              </div>
            ))
          : (meta.choices ?? []).map((choice, index) => (
              <AnswerCapsule key={index} labels={[choice]} />
            ))}
      </div>
    </div>
  );
}

/** What the user picked, as a capsule per question. */
function SettledAnswerChoices({
  meta,
  rowTitle,
  inline,
}: {
  meta: SettledQuestion;
  rowTitle: string;
  inline: boolean;
}) {
  const questions = meta.questions;
  const rows = questions.map((question) => ({
    question,
    values: meta.answers?.[question.id] ?? [],
  }));
  const withAnswers = rows.filter((row) => row.values.length > 0);
  return (
    <div
      className={
        inline
          ? "question-capsule-row flex min-w-0 flex-wrap items-center gap-1"
          : "question-capsule-row mt-1 flex min-w-0 flex-col gap-1 px-2.5"
      }
    >
      {withAnswers.length > 0
        ? withAnswers.map(({ question, values }) => {
            const prefix = question.header?.trim() || question.prompt;
            return (
              <AnswerCapsule
                key={question.id}
                question={question}
                values={values}
                // The row above already speaks for the first question; a
                // second one (or a title that differs) is named here.
                showQuestion={questions.length > 1 || prefix.trim() !== rowTitle}
              />
            );
          })
        : (meta.choices ?? []).map((choice, index) => (
            <AnswerCapsule key={index} labels={[choice]} />
          ))}
    </div>
  );
}

/**
 * One answer as a capsule: the chosen option, how many of how many, and the
 * other options behind a disclosure. Free text is shown verbatim in mono.
 */
function AnswerCapsule({
  question,
  values = [],
  labels: givenLabels,
  showQuestion = false,
}: {
  question?: UserQuestion;
  values?: string[];
  labels?: string[];
  showQuestion?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const labels = question
    ? values.map((value) => questionOptionByValue(question, value)?.label ?? value)
    : (givenLabels ?? []);
  const free = question
    ? values.filter((value) => !questionOptionByValue(question, value))
    : [];
  const total = question?.options.length ?? 0;
  const expandable = !!question && total > 0;
  const prefix =
    showQuestion && question
      ? question.header?.trim() || question.prompt
      : undefined;

  const content = (
    <>
      <span
        aria-hidden
        className="grid size-3.5 shrink-0 place-items-center rounded-full border border-accent/35 bg-accent/[0.13] text-accent"
      >
        <Check className="size-2" strokeWidth={2.6} />
      </span>
      {prefix ? (
        <>
          <span className="question-capsule-question max-w-[170px] shrink truncate text-[11px] text-content/40">
            {prefix}
          </span>
          <span
            aria-hidden
            className="question-capsule-question h-2.5 w-px shrink-0 bg-content/10"
          />
        </>
      ) : null}
      {labels.length > 1 ? (
        <span className="flex min-w-0 items-center gap-1 overflow-hidden">
          {labels.slice(0, 3).map((label, index) => (
            <span
              key={`${label}-${index}`}
              className="max-w-[90px] truncate rounded-[3px] border border-accent/35 bg-accent/[0.13] px-1.5 text-[11px] leading-[15px] text-content/90"
            >
              {label}
            </span>
          ))}
          {labels.length > 3 ? (
            <span className="shrink-0 text-[10px] text-content/40">
              +{labels.length - 3}
            </span>
          ) : null}
        </span>
      ) : (
        <span
          className={`min-w-0 truncate text-content/90 ${
            free.length > 0 ? "font-mono text-[11.5px]" : "font-medium"
          }`}
        >
          {labels[0]}
        </span>
      )}
      {free.length > 0 ? (
        <span className="shrink-0 rounded-[3px] border border-content/10 px-1 py-0.5 text-[9px] uppercase tracking-[0.06em] text-content/30">
          {t("transcript.question.free")}
        </span>
      ) : null}
      {expandable ? (
        <>
          <span aria-hidden className="h-2.5 w-px shrink-0 bg-content/10" />
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-content/30">
            {values.length}/{total}
          </span>
        </>
      ) : null}
      {expandable ? (
        <ChevronRight
          aria-hidden
          className={`size-3 shrink-0 text-content/30 transition-transform ${
            open ? "rotate-90" : ""
          }`}
          strokeWidth={2}
        />
      ) : null}
    </>
  );

  const shell =
    "inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 self-start rounded-[4px] border border-content/10 bg-content/[0.04] pl-[5px] pr-2 text-[12px] leading-none transition-colors";

  return (
    <div className="flex min-w-0 flex-col">
      {expandable ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className={`${shell} cursor-pointer hover:border-content/[0.17] hover:bg-content/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
        >
          {content}
        </button>
      ) : (
        <span className={shell}>{content}</span>
      )}
      {open && expandable ? (
        <div className="mt-1 max-w-[440px] rounded-[6px] border border-content/10 bg-content/[0.04] p-1 shadow-lg">
          <div
            role="list"
            aria-label={t("transcript.question.options")}
            className="flex flex-col gap-0.5"
          >
            {question!.options.map((option) => {
              const chosen = values.some(
                (value) =>
                  questionOptionByValue(question!, value)?.id === option.id ||
                  value === option.id,
              );
              return (
                <div
                  key={option.id}
                  role="listitem"
                  className={`flex items-center gap-2 rounded-[3px] px-2 py-1 text-[12px] ${
                    chosen
                      ? "text-content/90"
                      : "text-content/50 hover:bg-content/[0.05] hover:text-content/70"
                  }`}
                >
                  <span className="grid w-3 shrink-0 place-items-center">
                    {chosen ? (
                      <Check aria-hidden
                        className="size-2.5 text-accent"
                        strokeWidth={2.6}
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 truncate">{option.label}</span>
                  {chosen ? (
                    <span className="ml-auto shrink-0 text-[9px] uppercase tracking-[0.06em] text-accent/70">
                      {t("transcript.question.chosen")}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A question that was skipped: dashed, dash mark, no accent. */
function NeutralCapsule({ label }: { label: string }) {
  return (
    <span className="inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-[4px] border border-dashed border-content/[0.17] px-2 text-[12px] leading-none text-content/50">
      <span
        aria-hidden
        className="grid size-3.5 shrink-0 place-items-center rounded-full border border-content/20 text-content/40"
      >
        <Minus className="size-2" strokeWidth={2.2} />
      </span>
      <span className="truncate">{label}</span>
    </span>
  );
}
