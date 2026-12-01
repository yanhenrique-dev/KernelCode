const MATCH_CAP = 999;
// Bound once: whole-word checks run once per match, so a literal in the helper
// would allocate a RegExp for every character of every search result.
const WORD_CHARACTER_RE = /[\p{L}\p{N}_]/u;
const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
]);

export type SearchOptions = {
  caseSensitive: boolean;
  wholeWord: boolean;
  regexp: boolean;
};

export type SearchResult<T> = {
  matches: T[];
  capped: boolean;
  invalid: boolean;
};

type TextMatch = { from: number; to: number };
type TextSegment = { node: Text; from: number; to: number };
type TextRun = { text: string; segments: TextSegment[]; key: Element };

export function findPreviewTextMatches(
  text: string,
  query: string,
  options: SearchOptions,
): SearchResult<TextMatch> {
  const pattern = searchPattern(query, options);
  if (!pattern) {
    return { matches: [], capped: false, invalid: Boolean(query) };
  }
  const matches: TextMatch[] = [];
  for (const match of text.matchAll(pattern)) {
    const value = match[0];
    const from = match.index;
    if (!value || from === undefined) continue;
    const to = from + value.length;
    if (options.wholeWord && !isWholeWord(text, from, to)) continue;
    if (matches.length >= MATCH_CAP) {
      return { matches, capped: true, invalid: false };
    }
    matches.push({ from, to });
  }
  return { matches, capped: false, invalid: false };
}

export function findPreviewRanges(
  root: HTMLElement,
  query: string,
  options: SearchOptions,
): SearchResult<Range> {
  const pattern = searchPattern(query, options);
  if (!pattern) {
    return { matches: [], capped: false, invalid: Boolean(query) };
  }

  const ranges: Range[] = [];
  for (const run of previewTextRuns(root)) {
    for (const match of run.text.matchAll(pattern)) {
      const value = match[0];
      const from = match.index;
      if (!value || from === undefined) continue;
      const to = from + value.length;
      if (options.wholeWord && !isWholeWord(run.text, from, to)) continue;
      if (ranges.length >= MATCH_CAP) {
        return { matches: ranges, capped: true, invalid: false };
      }
      const range = domRange(run, from, to, root.ownerDocument);
      if (range) ranges.push(range);
    }
  }
  return { matches: ranges, capped: false, invalid: false };
}

function searchPattern(query: string, options: SearchOptions): RegExp | null {
  if (!query) return null;
  const source = options.regexp
    ? query
    : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    return new RegExp(source, options.caseSensitive ? "gu" : "giu");
  } catch {
    return null;
  }
}

function isWholeWord(text: string, from: number, to: number): boolean {
  return !isWordCharacter(text[from - 1]) && !isWordCharacter(text[to]);
}

function isWordCharacter(character: string | undefined): boolean {
  return character ? WORD_CHARACTER_RE.test(character) : false;
}

function previewTextRuns(root: HTMLElement): TextRun[] {
  const showText = root.ownerDocument.defaultView?.NodeFilter.SHOW_TEXT ?? 4;
  const walker = root.ownerDocument.createTreeWalker(root, showText);
  const runs: TextRun[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text) || !node.data) continue;
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest("script, style, noscript, [hidden], [aria-hidden='true']")
    ) {
      continue;
    }
    const key = blockContainer(parent, root);
    let run = runs[runs.length - 1];
    if (!run || run.key !== key) {
      run = { text: "", segments: [], key };
      runs.push(run);
    }
    const from = run.text.length;
    run.text += node.data;
    run.segments.push({ node, from, to: run.text.length });
  }
  return runs;
}

function blockContainer(element: Element, root: HTMLElement): Element {
  for (
    let current: Element | null = element;
    current;
    current = current.parentElement
  ) {
    if (current === root || BLOCK_ELEMENTS.has(current.localName))
      return current;
  }
  return root;
}

function domRange(
  run: TextRun,
  from: number,
  to: number,
  document: Document,
): Range | null {
  const start = run.segments.find(
    (segment) => from >= segment.from && from < segment.to,
  );
  const endOffset = to - 1;
  const end = run.segments.find(
    (segment) => endOffset >= segment.from && endOffset < segment.to,
  );
  if (!start || !end) return null;
  const range = document.createRange();
  range.setStart(start.node, from - start.from);
  range.setEnd(end.node, to - end.from);
  return range;
}
