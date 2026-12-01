import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { registerPreviewSearchController } from "./filePreviewSearchController";
import {
  clearHighlights,
  paintHighlights,
  revealRange,
} from "./filePreviewSearchHighlights";
import {
  findPreviewRanges,
  type SearchResult,
} from "./filePreviewSearchMatches";

export function useFilePreviewSearch({
  active,
  contentVersion,
}: {
  active: boolean;
  contentVersion: string;
}) {
  const { t } = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef(active);
  const openRef = useRef(false);
  const matchesRef = useRef<Range[]>([]);
  const currentRef = useRef(-1);
  const signatureRef = useRef("");
  const revealRef = useRef(false);
  const ownerRef = useRef(Symbol("file-preview-search"));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regexp, setRegexp] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [result, setResult] = useState<Omit<SearchResult<Range>, "matches">>({
    capped: false,
    invalid: false,
  });
  const [total, setTotal] = useState(0);
  const [mutationVersion, setMutationVersion] = useState(0);
  activeRef.current = active;
  openRef.current = open;

  const focusInput = useCallback(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, []);

  const openSearch = useCallback(() => {
    openRef.current = true;
    revealRef.current = true;
    setOpen(true);
    focusInput();
  }, [focusInput]);

  const closeSearch = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    clearHighlights(ownerRef.current);
    const previewLabel = t("markdown.preview");
    requestAnimationFrame(() => {
      // Match the attribute value directly: a translated label can contain
      // quotes or brackets that would break a synthesized CSS selector.
      for (const node of rootRef.current?.querySelectorAll<HTMLElement>(
        "[aria-label]",
      ) ?? []) {
        if (node.getAttribute("aria-label") === previewLabel) {
          node.focus();
          return;
        }
      }
    });
  }, [t]);

  const step = useCallback((delta: number) => {
    const matches = matchesRef.current;
    if (matches.length === 0) return;
    const next =
      (Math.max(0, currentRef.current) + delta + matches.length) %
      matches.length;
    currentRef.current = next;
    setCurrent(next);
    paintHighlights(ownerRef.current, matches, next);
    revealRange(matches[next], contentRef.current);
  }, []);

  useLayoutEffect(() => {
    return registerPreviewSearchController({
      root: () => rootRef.current,
      active: () => activeRef.current,
      open: openSearch,
      close: closeSearch,
      isOpen: () => openRef.current,
      next: () => step(1),
      previous: () => step(-1),
    });
  }, [closeSearch, openSearch, step]);

  useLayoutEffect(() => {
    if (active) return;
    openRef.current = false;
    setOpen(false);
    clearHighlights(ownerRef.current);
  }, [active]);

  useEffect(() => {
    if (!open || !contentRef.current) return;
    const observer = new MutationObserver(() => {
      setMutationVersion((version) => version + 1);
    });
    observer.observe(contentRef.current, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [open]);

  useLayoutEffect(() => {
    const root = contentRef.current;
    if (!open || !active || !root || !query) {
      matchesRef.current = [];
      currentRef.current = -1;
      setCurrent(-1);
      setTotal(0);
      setResult({ capped: false, invalid: false });
      clearHighlights(ownerRef.current);
      return;
    }

    const signature = `${query}\0${caseSensitive}\0${wholeWord}\0${regexp}`;
    const search = findPreviewRanges(root, query, {
      caseSensitive,
      wholeWord,
      regexp,
    });
    const nextCurrent =
      search.matches.length === 0
        ? -1
        : signatureRef.current === signature
          ? Math.min(Math.max(0, currentRef.current), search.matches.length - 1)
          : 0;
    signatureRef.current = signature;
    matchesRef.current = search.matches;
    currentRef.current = nextCurrent;
    setCurrent(nextCurrent);
    setTotal(search.matches.length);
    setResult({ capped: search.capped, invalid: search.invalid });
    paintHighlights(ownerRef.current, search.matches, nextCurrent);
    if (revealRef.current && nextCurrent >= 0) {
      revealRange(search.matches[nextCurrent], root);
    }
    revealRef.current = false;
  }, [
    active,
    caseSensitive,
    contentVersion,
    mutationVersion,
    open,
    query,
    regexp,
    wholeWord,
  ]);

  useEffect(
    () => () => {
      clearHighlights(ownerRef.current);
    },
    [],
  );

  const updateQuery = useCallback((value: string) => {
    revealRef.current = true;
    setQuery(value);
  }, []);

  const toggleCaseSensitive = useCallback(() => {
    revealRef.current = true;
    setCaseSensitive((value) => !value);
  }, []);

  const toggleWholeWord = useCallback(() => {
    revealRef.current = true;
    setWholeWord((value) => !value);
  }, []);

  const toggleRegexp = useCallback(() => {
    revealRef.current = true;
    setRegexp((value) => !value);
  }, []);

  return {
    rootRef,
    contentRef,
    inputRef,
    open,
    query,
    caseSensitive,
    wholeWord,
    regexp,
    current,
    capped: result.capped,
    invalid: result.invalid,
    total,
    openSearch,
    closeSearch,
    step,
    updateQuery,
    toggleCaseSensitive,
    toggleWholeWord,
    toggleRegexp,
  };
}
