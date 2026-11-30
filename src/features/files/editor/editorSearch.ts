import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  highlightSelectionMatches,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  searchPanelOpen,
  setSearchQuery,
} from "@codemirror/search";
import {
  EditorSelection,
  Prec,
  type Extension,
  type SelectionRange,
} from "@codemirror/state";
import {
  EditorView,
  keymap,
  runScopeHandlers,
  type KeyBinding,
  type Panel,
  type ViewUpdate,
} from "@codemirror/view";
import { MOD, ALT, SHIFT } from "../../../platform/tauri/platform";
import { openFindInActiveFilePreview } from "../ui/FilePreviewSearch";
import type { EditorFindAction } from "./editorFindIntent";
import {
  loadLocale,
  t as translate,
  type LocaleKey,
} from "../../../shared/lib/locale";

const tr = (key: LocaleKey, vars?: Record<string, string | number>) =>
  translate(loadLocale(), key, vars);

const MATCH_CAP = 999;
const panels = new WeakMap<EditorView, FindPanel>();

type SearchMatchRange = { from: number; to: number };

export function matchIndexAtSelection(
  matches: SearchMatchRange[],
  selection: { from: number; to: number },
): number {
  let low = 0;
  let high = matches.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const match = matches[middle];
    if (match.from < selection.from || (match.from === selection.from && match.to < selection.to)) {
      low = middle + 1;
    } else if (
      match.from > selection.from ||
      (match.from === selection.from && match.to > selection.to)
    ) {
      high = middle - 1;
    } else {
      return middle + 1;
    }
  }
  return 0;
}

export function runEditorFindAction(action: EditorFindAction): boolean {
  const view = editorViewForFind();
  if (!view) return false;

  switch (action) {
    case "find":
      openSearchPanel(view);
      return true;
    case "replace":
      return openReplacePanel(view);
    case "next":
      return findNext(view);
    case "previous":
      return findPrevious(view);
    case "close":
      if (!searchPanelOpen(view.state)) return false;
      closeSearchPanel(view);
      return true;
  }
}

function isUsableEditorElement(node: Element): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return !isHiddenEditorHost(node);
}

export function isHiddenEditorHost(node: {
  closest: (selector: string) => unknown;
  checkVisibility?: () => boolean;
}): boolean {
  if (node.closest(".hidden, .invisible, [hidden], [aria-hidden='true']")) {
    return true;
  }
  if (typeof node.checkVisibility === "function" && !node.checkVisibility()) {
    return true;
  }
  return false;
}

function editorElementForFind(): HTMLElement | null {
  const focused = focusedEditorElement();
  if (focused && isUsableEditorElement(focused)) return focused;
  for (const node of document.querySelectorAll(".cm-editor")) {
    if (node instanceof HTMLElement && isUsableEditorElement(node)) return node;
  }
  return null;
}

function focusedEditorElement(): HTMLElement | null {
  const active = document.activeElement;
  if (active instanceof Element) {
    const fromActive = active.closest(".cm-editor");
    if (fromActive instanceof HTMLElement) return fromActive;
  }
  const focused = document.querySelector(".cm-editor.cm-focused");
  return focused instanceof HTMLElement ? focused : null;
}

function editorViewForFind(): EditorView | null {
  const el = editorElementForFind();
  return el ? EditorView.findFromDOM(el) : null;
}

export function openFindInActiveEditor(): boolean {
  if (openFindInActiveFilePreview()) return true;
  const view = editorViewForFind();
  if (!view) return false;
  openSearchPanel(view);
  return true;
}

function openReplacePanel(view: EditorView): boolean {
  openSearchPanel(view);
  panels.get(view)?.setReplaceVisible(true, true);
  return true;
}

function findKeymap(): KeyBinding[] {
  return [
    {
      key: "Mod-f",
      run: openSearchPanel,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "Mod-Alt-f",
      run: openReplacePanel,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "F3",
      run: findNext,
      shift: findPrevious,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "Mod-g",
      run: findNext,
      shift: findPrevious,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "Escape",
      run: closeSearchPanel,
      scope: "editor search-panel",
    },
  ];
}

class FindPanel implements Panel {
  readonly view: EditorView;
  readonly dom: HTMLElement;
  readonly top = true;
  query: SearchQuery;
  private replaceVisible = false;
  private composing = false;
  private readonly searchField: HTMLInputElement;
  private readonly replaceField: HTMLInputElement;
  private readonly count: HTMLElement;
  private readonly caseButton: HTMLButtonElement;
  private readonly wordButton: HTMLButtonElement;
  private readonly regexButton: HTMLButtonElement;
  private readonly expandButton: HTMLButtonElement;
  private readonly replaceRow: HTMLElement;
  private matches: SearchMatchRange[] = [];
  private countCapped = false;

  constructor(view: EditorView) {
    this.view = view;
    this.query = getSearchQuery(view.state);
    panels.set(view, this);

    this.searchField = inputField(tr("search.find.find"), {
      name: "search",
      "main-field": "true",
      value: this.query.search,
    });
    this.replaceField = inputField(tr("search.find.replace"), {
      name: "replace",
      value: this.query.replace,
    });
    this.count = elt("span", { class: "cm-find-count" });
    this.caseButton = toggleButton(
      "Aa",
      tr("search.find.match_case", { alt: ALT }),
      "",
    );
    this.wordButton = toggleButton(
      "ab",
      tr("search.find.match_whole_word", { alt: ALT }),
      "",
    );
    this.regexButton = toggleButton(
      ".*",
      tr("search.find.match_regexp", { alt: ALT }),
      "",
    );
    this.expandButton = iconButton(
      "cm-find-expand",
      tr("editor.search.toggle_replace"),
      `${MOD}${ALT}F`,
      svgIcon("M6 4l4 4-4 4"),
    );
    this.expandButton.setAttribute("aria-expanded", "false");

    const prevButton = iconButton(
      "cm-find-step",
      translate(loadLocale(), "search.find.prev_match"),
      `${MOD}${SHIFT}G`,
      svgIcon("M4 10l4-4 4 4"),
    );
    const nextButton = iconButton(
      "cm-find-step",
      translate(loadLocale(), "search.find.next_match"),
      `${MOD}G`,
      svgIcon("M4 6l4 4 4-4"),
    );
    const closeButton = iconButton(
      "cm-find-close",
      tr("search.find.close_escape"),
      "",
      svgIcon("M4.5 4.5l7 7M11.5 4.5l-7 7"),
    );

    this.replaceRow = elt(
      "div",
      { class: "cm-find-row cm-find-replace-row" },
      elt("div", { class: "cm-find-query" }, this.replaceField),
      elt(
        "div",
        { class: "cm-find-replace-actions" },
        textButton(tr("search.find.replace"), () => replaceNext(this.view)),
        textButton(tr("search.find.replace_all"), () => replaceAll(this.view)),
      ),
    );

    this.dom = elt(
      "div",
      { class: "cm-find", onkeydown: (event) => this.onKeyDown(event) },
      this.expandButton,
      elt(
        "div",
        { class: "cm-find-fields" },
        elt(
          "div",
          { class: "cm-find-row" },
          elt(
            "div",
            { class: "cm-find-query cm-find-search" },
            this.searchField,
            this.count,
          ),
          elt(
            "div",
            { class: "cm-find-toggles" },
            this.caseButton,
            this.wordButton,
            this.regexButton,
          ),
        ),
        this.replaceRow,
      ),
      elt("div", { class: "cm-find-nav" }, prevButton, nextButton, closeButton),
    );

    this.searchField.addEventListener("compositionstart", () => {
      this.composing = true;
    });
    this.searchField.addEventListener("compositionend", () => {
      this.composing = false;
      this.commit(true);
    });
    this.searchField.addEventListener("input", () => {
      if (!this.composing) this.commit(true);
    });
    this.replaceField.addEventListener("input", () => this.commit(false));
    this.caseButton.addEventListener("click", () =>
      this.toggle("caseSensitive"),
    );
    this.wordButton.addEventListener("click", () => this.toggle("wholeWord"));
    this.regexButton.addEventListener("click", () => this.toggle("regexp"));
    this.expandButton.addEventListener("click", () =>
      this.setReplaceVisible(!this.replaceVisible, this.replaceVisible),
    );
    prevButton.addEventListener("click", () => findPrevious(this.view));
    nextButton.addEventListener("click", () => findNext(this.view));
    closeButton.addEventListener("click", () => closeSearchPanel(this.view));

    this.syncControls();
    this.refreshCount();
  }

  mount() {
    this.searchField.select();
    this.reveal();
  }

  destroy() {
    panels.delete(this.view);
  }

  update(update: ViewUpdate) {
    let queryChanged = false;
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (!effect.is(setSearchQuery)) continue;
        queryChanged = true;
        if (!effect.value.eq(this.query)) {
          this.query = effect.value;
          this.searchField.value = this.query.search;
          this.replaceField.value = this.query.replace;
          this.syncControls();
        }
      }
    }
    if (update.docChanged || queryChanged) {
      this.refreshCount();
    } else if (update.selectionSet) {
      this.syncCount();
    }
  }

  setReplaceVisible(visible: boolean, focusReplace = false) {
    this.replaceVisible = visible;
    this.dom.classList.toggle("is-replace", visible);
    this.expandButton.setAttribute("aria-expanded", String(visible));
    if (visible && focusReplace) {
      this.replaceField.focus();
      this.replaceField.select();
    }
  }

  private toggle(flag: "caseSensitive" | "wholeWord" | "regexp") {
    this.query = new SearchQuery({
      search: this.searchField.value,
      replace: this.replaceField.value,
      caseSensitive:
        flag === "caseSensitive"
          ? !this.query.caseSensitive
          : this.query.caseSensitive,
      wholeWord:
        flag === "wholeWord" ? !this.query.wholeWord : this.query.wholeWord,
      regexp: flag === "regexp" ? !this.query.regexp : this.query.regexp,
      literal: true,
    });
    this.syncControls();
    this.view.dispatch({ effects: setSearchQuery.of(this.query) });
    this.reveal();
  }

  private commit(reveal: boolean) {
    const query = new SearchQuery({
      search: this.searchField.value,
      replace: this.replaceField.value,
      caseSensitive: this.query.caseSensitive,
      wholeWord: this.query.wholeWord,
      regexp: this.query.regexp,
      literal: true,
    });
    if (!query.eq(this.query)) {
      this.query = query;
      this.view.dispatch({ effects: setSearchQuery.of(query) });
    }
    if (reveal) this.reveal();
  }

  private reveal() {
    if (this.view.root.activeElement === this.view.contentDOM) return;
    const query = getSearchQuery(this.view.state);
    if (!query.valid) return;
    const selection = this.view.state.selection.main;
    const forward = query.getCursor(this.view.state, selection.from);
    let match = nextMatch(forward);
    if (!match) {
      match = nextMatch(query.getCursor(this.view.state, 0, selection.from));
    }
    if (!match) return;
    if (selection.from === match.from && selection.to === match.to) return;
    const range = EditorSelection.single(match.from, match.to);
    this.view.dispatch({
      selection: range,
      effects: scrollToSearchMatch(range.main, this.view),
      userEvent: "select.search",
    });
  }

  private syncControls() {
    setPressed(this.caseButton, this.query.caseSensitive);
    setPressed(this.wordButton, this.query.wholeWord);
    setPressed(this.regexButton, this.query.regexp);
  }

  private refreshCount() {
    if (!this.searchField.value || !this.query.valid) {
      this.matches = [];
      this.countCapped = false;
    } else {
      const result = countMatches(this.view);
      this.matches = result.matches;
      this.countCapped = result.capped;
    }
    this.syncCount();
  }

  private syncCount() {
    const value = this.searchField.value;
    if (!value) {
      this.count.textContent = "";
      this.count.dataset.state = "idle";
      this.dom.classList.remove("is-empty", "is-invalid");
      return;
    }
    if (!this.query.valid) {
      this.count.textContent = translate(loadLocale(), "search.find.invalid_regex");
      this.count.dataset.state = "invalid";
      this.dom.classList.add("is-invalid");
      this.dom.classList.remove("is-empty");
      return;
    }

    const total = this.matches.length;
    const current = matchIndexAtSelection(this.matches, this.view.state.selection.main);
    const capped = this.countCapped;
    this.dom.classList.toggle("is-empty", total === 0);
    this.dom.classList.remove("is-invalid");
    if (total === 0) {
      this.count.textContent = translate(loadLocale(), "search.find.no_results");
      this.count.dataset.state = "empty";
      return;
    }
    const suffix = capped ? "+" : "";
    this.count.textContent =
      current > 0
        ? tr("search.find.count", { current, total, capped: suffix })
        : `${total}${suffix}`;
    this.count.dataset.state = "ok";
  }

  private onKeyDown(event: Event) {
    const keyEvent = event as KeyboardEvent;
    if (runScopeHandlers(this.view, keyEvent, "search-panel")) {
      keyEvent.preventDefault();
      return;
    }
    if (
      keyEvent.altKey &&
      !keyEvent.metaKey &&
      !keyEvent.ctrlKey &&
      !keyEvent.shiftKey
    ) {
      if (keyEvent.code === "KeyC") {
        keyEvent.preventDefault();
        this.toggle("caseSensitive");
        return;
      }
      if (keyEvent.code === "KeyW") {
        keyEvent.preventDefault();
        this.toggle("wholeWord");
        return;
      }
      if (keyEvent.code === "KeyR") {
        keyEvent.preventDefault();
        this.toggle("regexp");
        return;
      }
    }
    if (keyEvent.key !== "Enter") return;
    // Only the two fields own Enter. Letting it through on a focused button
    // preserves the native click — the replace buttons have no keybinding.
    if (
      keyEvent.target !== this.searchField &&
      keyEvent.target !== this.replaceField
    ) {
      return;
    }
    keyEvent.preventDefault();
    if (keyEvent.target === this.replaceField) {
      replaceNext(this.view);
      return;
    }
    (keyEvent.shiftKey ? findPrevious : findNext)(this.view);
  }
}

function countMatches(view: EditorView): {
  matches: SearchMatchRange[];
  capped: boolean;
} {
  const query = getSearchQuery(view.state);
  if (!query.valid) return { matches: [], capped: false };
  const cursor = query.getCursor(view.state);
  const matches: SearchMatchRange[] = [];
  for (let match = nextMatch(cursor); match; match = nextMatch(cursor)) {
    matches.push({ from: match.from, to: match.to });
    if (matches.length >= MATCH_CAP) return { matches, capped: true };
  }
  return { matches, capped: false };
}

function nextMatch(
  cursor: Iterator<{ from: number; to: number }>,
): { from: number; to: number } | null {
  const result = cursor.next();
  return result.done ? null : result.value;
}

function inputField(
  label: string,
  attrs: Record<string, string>,
): HTMLInputElement {
  return elt("input", {
    type: "text",
    placeholder: label,
    "aria-label": label,
    autocomplete: "off",
    autocorrect: "off",
    autocapitalize: "off",
    spellcheck: "false",
    ...attrs,
  });
}

function toggleButton(label: string, title: string, shortcut: string) {
  const button = elt(
    "button",
    {
      type: "button",
      class: "cm-find-toggle",
      title: shortcut ? `${title} (${shortcut})` : title,
      "aria-label": title,
      "aria-pressed": "false",
      tabindex: "-1",
    },
    label,
  );
  return button;
}

function iconButton(
  className: string,
  title: string,
  shortcut: string,
  icon: Node,
) {
  return elt(
    "button",
    {
      type: "button",
      class: className,
      title: shortcut ? `${title} (${shortcut})` : title,
      "aria-label": title,
      tabindex: "-1",
    },
    icon,
  );
}

function textButton(label: string, onClick: () => void) {
  // Unlike the toolbar buttons, these have no keybinding, so they must stay in
  // the tab order: Tab from the replace field reaches both replace actions.
  return elt(
    "button",
    {
      type: "button",
      class: "cm-find-text",
      onclick: onClick,
    },
    label,
  );
}

function setPressed(button: HTMLButtonElement, pressed: boolean) {
  button.setAttribute("aria-pressed", String(pressed));
  button.classList.toggle("is-active", pressed);
}

function svgIcon(path: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of path.split("M").slice(1)) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
    node.setAttribute("d", `M${d}`);
    svg.append(node);
  }
  return svg;
}

type Attrs = Record<
  string,
  string | boolean | ((event: Event) => void) | null | undefined
>;

function elt<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs,
  ...children: Array<Node | string | null | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(
          key.slice(2).toLowerCase(),
          value as EventListener,
        );
        continue;
      }
      if (value === true) {
        node.setAttribute(key, "");
        continue;
      }
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (!child) continue;
    node.append(child);
  }
  return node;
}

const findTheme = EditorView.theme(
  {
    "&": {
      position: "relative",
    },
    ".cm-panels.cm-panels-top": {
      position: "sticky",
      top: "0",
      right: "0",
      left: "0",
      width: "100%",
      minWidth: "0",
      maxWidth: "none",
      flexShrink: "0",
      zIndex: "40",
      backgroundColor: "transparent",
      border: "0",
      borderBottom: "1px solid var(--color-stroke)",
      pointerEvents: "auto",
    },
    ".cm-panel.cm-find": {
      display: "flex",
      alignItems: "stretch",
      gap: "4px",
      boxSizing: "border-box",
      width: "100%",
      padding: "4px 8px",
      border: "0",
      backgroundColor: "transparent",
      color: "var(--color-content)",
    },
    ".cm-find-expand, .cm-find-step, .cm-find-close, .cm-find-toggle, .cm-find-text":
      {
        display: "grid",
        placeItems: "center",
        margin: "0",
        padding: "0",
        border: "0",
        borderRadius: "6px",
        background: "transparent",
        color: "color-mix(in srgb, var(--color-content) 62%, transparent)",
        cursor: "pointer",
      },
    ".cm-find-expand:hover, .cm-find-step:hover, .cm-find-close:hover, .cm-find-toggle:hover, .cm-find-text:hover":
      {
        backgroundColor:
          "color-mix(in srgb, var(--color-content) 10%, transparent)",
        color: "var(--color-content)",
      },
    ".cm-find-expand": {
      width: "20px",
      alignSelf: "stretch",
    },
    ".cm-find-expand svg": {
      transition: "transform 0.12s ease",
    },
    ".cm-find.is-replace .cm-find-expand svg": {
      transform: "rotate(90deg)",
    },
    ".cm-find-fields": {
      display: "flex",
      flex: "1",
      flexDirection: "column",
      gap: "4px",
      minWidth: "0",
    },
    ".cm-find-row": {
      display: "flex",
      alignItems: "center",
      gap: "4px",
      minWidth: "0",
    },
    ".cm-find-replace-row": {
      display: "none",
    },
    ".cm-find.is-replace .cm-find-replace-row": {
      display: "flex",
    },
    ".cm-find-query": {
      display: "flex",
      alignItems: "center",
      boxSizing: "border-box",
      minWidth: "0",
      flex: "1 1 240px",
      height: "26px",
      padding: "0 8px",
      border:
        "1px solid color-mix(in srgb, var(--color-content) 12%, transparent)",
      borderRadius: "6px",
      backgroundColor:
        "color-mix(in srgb, var(--color-content) 6%, transparent)",
    },
    ".cm-find.is-empty .cm-find-search, .cm-find.is-invalid .cm-find-search": {
      borderColor: "color-mix(in srgb, #f87171 55%, transparent)",
    },
    ".cm-find input": {
      minWidth: "0",
      flex: "1",
      height: "24px",
      margin: "0",
      padding: "0",
      border: "0",
      outline: "none",
      background: "transparent",
      color: "var(--color-content)",
      fontFamily: "var(--font-mono)",
      fontSize: "12px",
      userSelect: "text",
    },
    // The input clears the native outline; keep an equally visible keyboard
    // indicator on the field itself (the surrounding query box is not focused).
    ".cm-find input:focus-visible": {
      outline: "1px solid var(--color-accent)",
      outlineOffset: "-1px",
    },
    ".cm-find-count": {
      boxSizing: "border-box",
      width: "13ch",
      flex: "none",
      paddingLeft: "8px",
      overflow: "hidden",
      color: "color-mix(in srgb, var(--color-content) 45%, transparent)",
      fontFamily: "var(--font-mono)",
      fontSize: "11px",
      fontVariantNumeric: "tabular-nums",
      textAlign: "right",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    ".cm-find-count[data-state=empty], .cm-find-count[data-state=invalid]": {
      color: "#f87171",
    },
    ".cm-find-toggles, .cm-find-nav, .cm-find-replace-actions": {
      display: "flex",
      alignItems: "center",
      gap: "2px",
    },
    ".cm-find-toggle": {
      width: "24px",
      height: "24px",
      fontFamily: "var(--font-mono)",
      fontSize: "11px",
      fontWeight: "600",
    },
    ".cm-find-toggle.is-active": {
      backgroundColor:
        "color-mix(in srgb, var(--color-accent) 28%, transparent)",
      color: "var(--color-content)",
    },
    ".cm-find-step, .cm-find-close": {
      width: "24px",
      height: "24px",
    },
    ".cm-find-text": {
      height: "24px",
      padding: "0 8px",
      fontSize: "11px",
    },
    ".cm-searchMatch": {
      backgroundColor: "color-mix(in srgb, #e2c08d 46%, transparent)",
    },
    ".cm-searchMatch-selected": {
      backgroundColor:
        "color-mix(in srgb, var(--color-accent) 52%, transparent)",
    },
    ".cm-selectionMatch": {
      backgroundColor:
        "color-mix(in srgb, var(--color-content) 14%, transparent)",
    },
  },
  { dark: true },
);

function scrollToSearchMatch(range: SelectionRange, view: EditorView) {
  const coords = view.coordsAtPos(range.from);
  const scroller = view.scrollDOM;
  if (coords) {
    const rect = scroller.getBoundingClientRect();
    if (coords.top >= rect.top && coords.bottom <= rect.bottom) {
      return EditorView.scrollIntoView(range, { y: "nearest", yMargin: 24 });
    }
  }
  return EditorView.scrollIntoView(range, { y: "center" });
}

export const editorSearch: Extension = [
  search({
    top: true,
    literal: true,
    createPanel: (view) => new FindPanel(view),
    scrollToMatch: scrollToSearchMatch,
  }),
  highlightSelectionMatches(),
  Prec.high(keymap.of(findKeymap())),
  findTheme,
];
