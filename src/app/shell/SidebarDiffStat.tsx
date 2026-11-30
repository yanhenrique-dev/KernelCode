import { useLayoutEffect, useRef } from "react";
import { useLocale } from "../../shared/lib/locale";
import { formatInteger } from "../../shared/lib/numbers";

/** The `+additions -deletions` label, or an empty string for no changes. */
export function diffStatLabel(additions: number, deletions: number): string {
  return [
    additions > 0 ? `+${formatInteger(additions)}` : "",
    deletions > 0 ? `-${formatInteger(deletions)}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function DiffStat({
  additions,
  deletions,
}: {
  additions: number;
  deletions: number;
}) {
  const { t } = useLocale();
  const containerRef = useRef<HTMLSpanElement>(null);
  const contentRef = useRef<HTMLSpanElement>(null);
  const hasChanges = additions > 0 || deletions > 0;

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    let availableWidth = 0;
    let textWidth = 0;
    let fontSize = parseFloat(content.style.fontSize) || 11;
    let frame = 0;
    // Observe both boxes after layout. Repeated font writes and synchronous
    // measurements here used to force whole-workspace layout on navigation.
    // The gap uses em units, so the complete label scales with its font size.
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === container)
          availableWidth = entry.contentRect.width;
        else textWidth = entry.contentRect.width;
      }
      if (!availableWidth || !textWidth || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const next = Math.max(
          0.1,
          Math.min(
            11,
            Math.floor((fontSize * availableWidth * 10) / textWidth) / 10,
          ),
        );
        if (next === fontSize) return;
        content.style.fontSize = `${next}px`;
        fontSize = next;
      });
    });
    observer.observe(container);
    observer.observe(content);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [hasChanges]);

  if (!hasChanges) return null;

  const label = diffStatLabel(additions, deletions);

  return (
    <span
      ref={containerRef}
      title={`${label} ${t("shell.project.uncommitted")}`}
      className="flex h-full w-full min-w-0 items-center justify-center overflow-hidden"
    >
      <span
        ref={contentRef}
        className="flex shrink-0 items-center gap-[0.55em] whitespace-nowrap font-sans text-[11px] font-semibold tabular-nums"
      >
        {additions > 0 ? (
          <span className="text-diff-add-fg">
            +<TightDiffNumber value={additions} />
          </span>
        ) : null}
        {deletions > 0 ? (
          <span className="text-diff-del-fg">
            -<TightDiffNumber value={deletions} />
          </span>
        ) : null}
      </span>
    </span>
  );
}

function TightDiffNumber({ value }: { value: number }) {
  const [first, ...rest] = formatInteger(value).split(",");
  return (
    <>
      {first}
      {rest.map((part, index) => (
        <span key={index}>
          <span className="-mr-px">,</span>
          {part}
        </span>
      ))}
    </>
  );
}
