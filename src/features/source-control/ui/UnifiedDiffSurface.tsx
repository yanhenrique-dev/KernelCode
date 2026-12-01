import { useRef, type ReactNode, type RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type {
  ReviewDocument,
  ReviewRow,
} from "../model/unifiedDiffDocument";
import type { RowWindow } from "../model/unifiedDiffWindow";

export type DiffFileSection = {
  fileId: string;
  start: number;
  end: number;
};

type Props = {
  fill: boolean;
  document: ReviewDocument;
  sections: DiffFileSection[];
  range: RowWindow;
  renderRow: (row: ReviewRow, lane?: "gutter" | "code") => ReactNode;
  content: RefObject<HTMLDivElement | null>;
  bindScroller: (node: HTMLDivElement | null) => void;
  bindCodeScroller: (node: HTMLDivElement | null) => void;
  bindHorizontalBar: (node: HTMLDivElement | null) => void;
  syncHorizontal: (source: HTMLDivElement) => void;
};

/** The virtualized scrollport: sticky file sections, the gutter and code lanes,
 * and the shared horizontal scrollbar below them. */
export function UnifiedDiffSurface({
  fill,
  document,
  sections,
  range,
  renderRow,
  content,
  bindScroller,
  bindCodeScroller,
  bindHorizontalBar,
  syncHorizontal,
}: Props) {
  const { t } = useLocale();
  const hoveredGutter = useRef<HTMLElement | null>(null);
  const clearHover = () => {
    hoveredGutter.current?.classList.remove("is-hovered");
    hoveredGutter.current = null;
  };
  return (
    <>
      <div className={fill ? "relative min-h-0 flex-1" : "relative"}>
        <div
          ref={bindScroller}
          role="region"
          aria-label={t("git.diff.unified.label")}
          tabIndex={0}
          className={`unified-diff diff-review-scroll outline-none ${fill ? "h-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-none" : "overflow-x-clip"}`}
        >
          <div
            ref={content}
            className="diff-review-content font-mono"
            style={{
              height: document.totalHeight,
            }}
          >
            <div
              style={{
                paddingTop: sections.length
                  ? document.offsets[sections[0].start]
                  : range.padTop,
                paddingBottom: sections.length
                  ? document.totalHeight -
                    document.offsets[sections[sections.length - 1].end]
                  : range.padBottom,
              }}
            >
              {sections.map((section) => {
                // Preserve the file's full height for native sticky constraints;
                // only its source rows inside the shared window are mounted.
                const start = Math.max(section.start + 1, range.start);
                const end = Math.max(start, Math.min(section.end, range.end));
                return (
                  <section key={section.fileId}>
                    {renderRow(document.rows[section.start])}
                    <div
                      className="diff-review-file-body"
                      onPointerOver={(event) => {
                        const row =
                          event.target instanceof Element
                            ? event.target.closest<HTMLElement>("[data-diff-row]")
                            : null;
                        const key = row?.dataset.diffRow;
                        const gutter = key
                          ? event.currentTarget.querySelector<HTMLElement>(
                              `[data-diff-gutter-row="${CSS.escape(key)}"]`,
                            )
                          : null;
                        if (gutter === hoveredGutter.current) return;
                        clearHover();
                        gutter?.classList.add("is-hovered");
                        hoveredGutter.current = gutter;
                      }}
                      onPointerLeave={clearHover}
                    >
                      <div
                        className="diff-review-gutter-lane select-none"
                        style={{
                          paddingTop:
                            document.offsets[start] -
                            document.offsets[section.start + 1],
                          paddingBottom:
                            document.offsets[section.end] -
                            document.offsets[end],
                        }}
                      >
                        {document.rows
                          .slice(start, end)
                          .map((row) => renderRow(row, "gutter"))}
                      </div>
                      <div
                        ref={bindCodeScroller}
                        className="diff-review-code-scroll"
                        onScroll={(event) =>
                          syncHorizontal(event.currentTarget)
                        }
                      >
                        <div
                          className="diff-review-code-lane"
                          style={{
                            paddingTop:
                              document.offsets[start] -
                              document.offsets[section.start + 1],
                            paddingBottom:
                              document.offsets[section.end] -
                              document.offsets[end],
                          }}
                        >
                          {document.rows
                            .slice(start, end)
                            .map((row) => renderRow(row, "code"))}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div
        ref={bindHorizontalBar}
        className="diff-review-horizontal-scroll font-mono"
        role="region"
        aria-label={t("git.diff.scroll_hint")}
        tabIndex={0}
        onScroll={(event) => syncHorizontal(event.currentTarget)}
      >
        <div
          style={{
            minWidth:
              "calc(var(--diff-code-min-width) + var(--diff-gutter-width))",
            height: 1,
          }}
        />
      </div>
    </>
  );
}
