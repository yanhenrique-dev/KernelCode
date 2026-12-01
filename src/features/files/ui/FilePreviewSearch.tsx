import type { ReactNode } from "react";
import { FilePreviewSearchBar } from "./FilePreviewSearchBar";
import { useFilePreviewSearch } from "./useFilePreviewSearch";

export {
  handleFilePreviewFindKey,
  openFindInActiveFilePreview,
} from "./filePreviewSearchController";
export { findPreviewTextMatches } from "./filePreviewSearchMatches";

export function FilePreviewSearch({
  active,
  contentVersion,
  children,
}: {
  active: boolean;
  contentVersion: string;
  children: ReactNode;
}) {
  const search = useFilePreviewSearch({ active, contentVersion });
  return (
    <div
      ref={search.rootRef}
      data-file-preview-search-open={search.open && active ? "" : undefined}
      className="flex h-full min-h-0 flex-col"
    >
      {search.open ? (
        <FilePreviewSearchBar
          inputRef={search.inputRef}
          query={search.query}
          caseSensitive={search.caseSensitive}
          wholeWord={search.wholeWord}
          regexp={search.regexp}
          current={search.current}
          total={search.total}
          capped={search.capped}
          invalid={search.invalid}
          onQueryChange={search.updateQuery}
          onToggleCaseSensitive={search.toggleCaseSensitive}
          onToggleWholeWord={search.toggleWholeWord}
          onToggleRegexp={search.toggleRegexp}
          onStep={search.step}
          onClose={search.closeSearch}
        />
      ) : null}
      <div ref={search.contentRef} className="min-h-0 flex-1">
        {children}
      </div>
    </div>
  );
}
