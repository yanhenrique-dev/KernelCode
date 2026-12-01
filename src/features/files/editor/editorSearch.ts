import { highlightSelectionMatches, search } from "@codemirror/search";
import { Prec, type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { findKeymap, scrollToSearchMatch } from "./editorSearchNavigation";
import { FindPanel } from "./editorSearchPanel";
import { findTheme } from "./editorSearchTheme";

export { matchIndexAtSelection } from "./editorSearchNavigation";
export {
  isHiddenEditorHost,
  openFindInActiveEditor,
  runEditorFindAction,
} from "./editorSearchNavigation";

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
