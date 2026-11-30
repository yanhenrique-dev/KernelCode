import { useLocale } from "../../../../shared/lib/locale";
import type { Block } from "../../model/session";
import { isProseBlock } from "../../model/transcriptActivity";
import { ActivityArticleBlock } from "../ActivityPhaseParts";
import { AgentMarkdown } from "../AgentMarkdown";
import type { ActivityPhasesProps } from "./ActivityPhases";
import { ActivityRow } from "./ActivityRows";

/** Full turn activity in transcript order, without the chat's work folding. */
export function MonoActivityTrail({
  blocks,
  live = false,
  cwd,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: Omit<ActivityPhasesProps, "done" | "padded"> & { live?: boolean }) {
  const { t } = useLocale();
  const steps = blocks.filter(
    (block) =>
      !block.internal &&
      !block.draft &&
      block.role !== "user" &&
      block.role !== "handoff" &&
      (block.text.trim() ||
        block.tool ||
        block.image ||
        block.taskList ||
        block.plan),
  );
  // What it said reads as text; the work between hangs on a short timeline.
  const segments: { prose: boolean; blocks: Block[] }[] = [];
  for (const block of steps) {
    const prose = isProseBlock(block);
    const last = segments[segments.length - 1];
    if (last && !prose && !last.prose) last.blocks.push(block);
    else segments.push({ prose, blocks: [block] });
  }
  return (
    <ol
      aria-label={t("transcript.activity_aria")}
      className="flex min-w-0 flex-col gap-3"
    >
      {segments.map((segment) => {
        const first = segment.blocks[0];
        if (segment.prose)
          return (
            <li
              key={first.id}
              data-mono-activity-block={first.id}
              className="mono-activity-prose min-w-0 px-1 text-content/80"
            >
              <AgentMarkdown
                text={first.text}
                cwd={cwd}
                onOpenFile={onOpenFile}
                className="mono-run-report"
              />
            </li>
          );
        return (
          <li
            key={first.id}
            className="mono-activity-steps flex min-w-0 flex-col px-1"
          >
            {segment.blocks.map((block, step) => (
              <div
                key={block.id}
                data-mono-activity-block={block.id}
                className="relative min-w-0 pl-4"
              >
                {/* The rail runs between the steps' dots, not past the ends. */}
                <span
                  aria-hidden="true"
                  className={`absolute left-[2.5px] w-px bg-content/12 ${
                    step === 0 ? "top-[13px]" : "top-0"
                  } ${
                    step === segment.blocks.length - 1 ? "h-[13px]" : "bottom-0"
                  } ${segment.blocks.length === 1 ? "hidden" : ""}`}
                />
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[10px] size-1.5 rounded-full bg-content/25"
                />
                {block.role === "plan" ||
                block.role === "tasks" ||
                block.role === "image" ? (
                  <ActivityArticleBlock block={block} />
                ) : (
                  <ActivityRow
                    block={block}
                    live={live}
                    cwd={cwd}
                    onApproval={onApproval}
                    onOpenFile={onOpenFile}
                    onOpenDiff={onOpenDiff}
                  />
                )}
              </div>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
