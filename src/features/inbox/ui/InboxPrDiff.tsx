import { useMemo } from "react";
import { t as enT, useLocale, type Translate } from "../../../shared/lib/locale";
import type { GithubPrDiff } from "../model/githubTasks";
import { mergePrDiff, parsePrPatch, type PrDiffFile } from "../../source-control/model/prDiff";
import { blocksFromLines, type UnifiedLine } from "../../source-control/model/unifiedDiff";
import { UnifiedDiffView, type UnifiedDiffFileModel } from "../../source-control/ui/UnifiedDiffView";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

type Props = {
  diff: GithubPrDiff;
  /** When true, show the whole file (no fold rows). */
  fullFile?: boolean;
  /** File to open and scroll to, such as one picked from the summary. */
  focusPath?: string;
};

export function InboxPrDiff({ diff, fullFile = false, focusPath }: Props) {
  const { t } = useLocale();
  const files = useMemo(() => {
    const parsed = mergePrDiff(diff.files, parsePrPatch(diff.patch));
    const context = fullFile ? Number.POSITIVE_INFINITY : undefined;
    return parsed.map((file) => toModel(file, diff.truncated, context, t));
  }, [diff, fullFile, t]);

  return (
    <UnifiedDiffView
      files={files}
      truncated={diff.truncated}
      totals={{ additions: diff.additions, deletions: diff.deletions }}
      fill={false}
      fileLayout="cards"
      initialExpansion="first"
      focusPath={focusPath}
    />
  );
}

function toModel(
  file: PrDiffFile,
  truncated: boolean,
  context?: number,
  tr: Translate = enTranslate,
): UnifiedDiffFileModel {
  const lines = file.lines.map(toUnifiedLine);
  return {
    id: file.path,
    path: file.path,
    label:
      file.status === "renamed" && file.previousPath
        ? `${file.previousPath} → ${file.path}`
        : file.path,
    binary: file.binary,
    emptyMessage:
      !file.binary && file.lines.length === 0
        ? truncated
          ? tr("diff.view.patch_too_large")
          : tr("diff.view.no_text")
        : undefined,
    additions: file.additions,
    deletions: file.deletions,
    blocks: blocksFromLines(lines, context),
  };
}

function toUnifiedLine(line: PrDiffFile["lines"][number]): UnifiedLine {
  return {
    kind: line.kind,
    text: line.text,
    oldNumber: line.oldNumber,
    newNumber: line.newNumber,
  };
}
