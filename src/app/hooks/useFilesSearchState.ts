import { useCallback, useState } from "react";

/**
 * In-sidebar file search: whether its input is open and a monotonic focus
 * token so a repeated "find in project" re-focuses the same mounted input.
 */
export function useFilesSearchState() {
  const [filesSearchOpen, setFilesSearchOpen] = useState(false);
  const [searchFocusToken, setSearchFocusToken] = useState(0);

  const openFilesSearch = useCallback(() => {
    setFilesSearchOpen(true);
    setSearchFocusToken((token) => token + 1);
  }, []);

  return {
    filesSearchOpen,
    setFilesSearchOpen,
    searchFocusToken,
    openFilesSearch,
  };
}
