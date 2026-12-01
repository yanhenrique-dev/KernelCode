import { memo } from "react";
import { Check, MessageSquarePlus } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { SyntaxToken } from "../../files/editor/syntaxTokens";
import type {
  ReviewRow,
  UnifiedDiffFileModel,
} from "../model/unifiedDiffDocument";
import type { DiffActions } from "./unifiedDiffActions";
import { FileHeader } from "./UnifiedDiffFileHeader";

export const ReviewRowView = memo(function ReviewRowView({
  row,
  lane,
  file,
  expanded,
  focused,
  busy,
  cards,
  actions,
  stageable,
  discardable,
  stickyHeader,
  tokens,
}: {
  row: ReviewRow;
  lane: "gutter" | "code";
  file: UnifiedDiffFileModel;
  expanded: boolean;
  focused: boolean;
  busy: boolean;
  cards: boolean;
  actions: DiffActions;
  stageable: boolean;
  discardable: boolean;
  stickyHeader: boolean;
  tokens?: SyntaxToken[];
}) {
  const { t } = useLocale();
  const style = { height: row.height };
  if (row.type === "gap")
    return <div className="diff-review-card-gap" style={style} />;
  if (row.type === "file")
    return (
      <div
        data-diff-file={file.path}
        data-diff-file-id={file.id}
        className={`diff-review-file-slot ${stickyHeader ? "is-sticky" : ""} ${expanded ? "is-expanded" : ""} ${cards ? "diff-review-card-header" : ""} ${focused ? "is-focused" : ""}`}
        style={style}
      >
        <FileHeader
          file={file}
          expanded={expanded}
          busy={busy}
          actions={actions}
          stageable={stageable}
          discardable={discardable}
          sticky={stickyHeader}
        />
      </div>
    );
  if (row.type === "line")
    return (
      <CodeLine
        row={row}
        lane={lane}
        file={file}
        actions={actions}
        tokens={tokens}
        busy={busy}
        cards={cards}
      />
    );
  const className = `diff-review-fixed-row ${cards ? "diff-review-card-row" : ""}`;
  if (row.type === "notice")
    return (
      <div className={className} style={style}>
        {lane === "code" ? (
          <span className="px-3 text-[12px] text-content/45">{row.text}</span>
        ) : null}
      </div>
    );
  if (row.type === "hunk")
    return (
      <div
        data-diff-hunk={lane === "code" ? row.key : undefined}
        className={`${className} diff-review-hunk`}
        style={style}
      >
        {lane === "gutter" ? (
          <span className="diff-review-hunk-columns select-none" aria-hidden>
            <span>{t("git.diff.old")}</span>
            <span>{t("git.diff.new")}</span>
          </span>
        ) : (
          <span className="min-w-0 truncate px-3 font-mono text-[11px] text-content/50">
            {row.text}
          </span>
        )}
      </div>
    );
  return null;
});

const CodeLine = memo(function CodeLine({
  row,
  lane,
  file,
  actions,
  tokens,
  busy,
  cards,
}: {
  row: Extract<ReviewRow, { type: "line" }>;
  lane: "gutter" | "code";
  file: UnifiedDiffFileModel;
  actions: DiffActions;
  tokens?: SyntaxToken[];
  busy: boolean;
  cards: boolean;
}) {
  const { t } = useLocale();
  const { line } = row;
  const added = line.kind === "add";
  const removed = line.kind === "del";
  const number = removed ? line.oldNumber : line.newNumber;
  const stagePos = row.stagePos;
  return (
    <div
      data-diff-line={lane === "code" ? "" : undefined}
      data-diff-gutter-row={lane === "gutter" ? row.key : undefined}
      data-diff-row={row.key}
      className={`diff-review-line ${added ? "is-add" : removed ? "is-del" : "is-context"} ${stagePos != null ? "is-stageable" : ""} ${cards ? "diff-review-card-row" : ""}`}
      style={{ height: row.height }}
    >
      {lane === "gutter" ? (
        <div className="diff-review-gutter select-none">
          <span className="diff-review-accent" aria-hidden="true" />
          <span
            className="diff-review-number diff-review-number-old"
            aria-hidden="true"
          >
            {line.oldNumber ?? ""}
          </span>
          <span className="diff-review-number" aria-hidden="true">
            {line.newNumber ?? ""}
          </span>
          <span
            data-diff-marker
            className="diff-review-marker"
            aria-hidden="true"
          >
            {added ? "+" : removed ? "−" : ""}
          </span>
          <div className="diff-review-line-actions">
            <button
              type="button"
              title={t("diff.comment.line", { line: number ?? "" })}
              aria-label={t("diff.comment.line", { line: number ?? "" })}
              onClick={(event) =>
                actions.comment(
                  file.path,
                  line,
                  event.currentTarget.getBoundingClientRect(),
                )
              }
              className="diff-review-line-action"
            >
              <MessageSquarePlus aria-hidden className="size-3" />
            </button>
            {stagePos != null ? (
              <button
                type="button"
                aria-label={t("diff.view.stage_hunk")}
                title={t("diff.view.stage_hunk")}
                disabled={busy}
                onClick={() => actions.stageHunk(file.id, stagePos)}
                className="diff-review-line-action"
              >
                <Check aria-hidden className="size-3" />
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {added || removed ? (
            <span className="sr-only select-none">
              {added
                ? t("diff.view.added_label")
                : t("diff.view.removed_label")}{" "}
            </span>
          ) : null}
          <span data-diff-code className="diff-review-code">
            {renderCode(line.text, tokens)}
          </span>
        </>
      )}
    </div>
  );
});

function renderCode(text: string, tokens?: SyntaxToken[]) {
  if (!tokens?.length || (tokens.length === 1 && !tokens[0]?.color)) return text;
  return tokens.map((piece, index) => (
    <span key={index} style={piece.color ? { color: piece.color } : undefined}>
      {piece.text}
    </span>
  ));
}
