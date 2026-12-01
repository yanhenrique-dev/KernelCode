import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceNext,
  SearchQuery,
  setSearchQuery,
} from "@codemirror/search";
import { EditorSelection } from "@codemirror/state";
import {
  runScopeHandlers,
  type EditorView,
  type Panel,
  type ViewUpdate,
} from "@codemirror/view";
import { loadLocale, t as translate } from "../../../shared/lib/locale";
import {
  countMatches,
  matchIndexAtSelection,
  nextMatch,
  registerFindPanel,
  scrollToSearchMatch,
  unregisterFindPanel,
  type SearchMatchRange,
} from "./editorSearchNavigation";
import {
  createFindPanelElements,
  setPressed,
  tr,
} from "./editorSearchPanelDom";

export class FindPanel implements Panel {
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
  private matches: SearchMatchRange[] = [];
  private countCapped = false;

  constructor(view: EditorView) {
    this.view = view;
    this.query = getSearchQuery(view.state);
    registerFindPanel(view, this);

    const elements = createFindPanelElements(view, this.query, (event) =>
      this.onKeyDown(event),
    );
    this.dom = elements.dom;
    this.searchField = elements.searchField;
    this.replaceField = elements.replaceField;
    this.count = elements.count;
    this.caseButton = elements.caseButton;
    this.wordButton = elements.wordButton;
    this.regexButton = elements.regexButton;
    this.expandButton = elements.expandButton;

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
    elements.prevButton.addEventListener("click", () => findPrevious(this.view));
    elements.nextButton.addEventListener("click", () => findNext(this.view));
    elements.closeButton.addEventListener("click", () =>
      closeSearchPanel(this.view),
    );

    this.syncControls();
    this.refreshCount();
  }

  mount() {
    this.searchField.select();
    this.reveal();
  }

  destroy() {
    unregisterFindPanel(this.view);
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
