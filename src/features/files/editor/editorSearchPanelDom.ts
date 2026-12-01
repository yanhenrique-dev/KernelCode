import {
  replaceAll,
  replaceNext,
  type SearchQuery,
} from "@codemirror/search";
import type { EditorView } from "@codemirror/view";
import { MOD, ALT, SHIFT } from "../../../platform/tauri/platform";
import {
  loadLocale,
  t as translate,
  type LocaleKey,
} from "../../../shared/lib/locale";

export const tr = (
  key: LocaleKey,
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

export function inputField(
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

export function toggleButton(label: string, title: string, shortcut: string) {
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

export function iconButton(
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

export function textButton(label: string, onClick: () => void) {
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

export function setPressed(button: HTMLButtonElement, pressed: boolean) {
  button.setAttribute("aria-pressed", String(pressed));
  button.classList.toggle("is-active", pressed);
}

export function svgIcon(path: string) {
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

export function elt<K extends keyof HTMLElementTagNameMap>(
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

export type FindPanelElements = {
  dom: HTMLElement;
  searchField: HTMLInputElement;
  replaceField: HTMLInputElement;
  count: HTMLElement;
  caseButton: HTMLButtonElement;
  wordButton: HTMLButtonElement;
  regexButton: HTMLButtonElement;
  expandButton: HTMLButtonElement;
  prevButton: HTMLButtonElement;
  nextButton: HTMLButtonElement;
  closeButton: HTMLButtonElement;
};

export function createFindPanelElements(
  view: EditorView,
  query: SearchQuery,
  onKeyDown: (event: Event) => void,
): FindPanelElements {
  const searchField = inputField(tr("search.find.find"), {
    name: "search",
    "main-field": "true",
    value: query.search,
  });
  const replaceField = inputField(tr("search.find.replace"), {
    name: "replace",
    value: query.replace,
  });
  const count = elt("span", { class: "cm-find-count" });
  const caseButton = toggleButton(
    "Aa",
    tr("search.find.match_case", { alt: ALT }),
    "",
  );
  const wordButton = toggleButton(
    "ab",
    tr("search.find.match_whole_word", { alt: ALT }),
    "",
  );
  const regexButton = toggleButton(
    ".*",
    tr("search.find.match_regexp", { alt: ALT }),
    "",
  );
  const expandButton = iconButton(
    "cm-find-expand",
    tr("editor.search.toggle_replace"),
    `${MOD}${ALT}F`,
    svgIcon("M6 4l4 4-4 4"),
  );
  expandButton.setAttribute("aria-expanded", "false");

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

  const replaceRow = elt(
    "div",
    { class: "cm-find-row cm-find-replace-row" },
    elt("div", { class: "cm-find-query" }, replaceField),
    elt(
      "div",
      { class: "cm-find-replace-actions" },
      textButton(tr("search.find.replace"), () => replaceNext(view)),
      textButton(tr("search.find.replace_all"), () => replaceAll(view)),
    ),
  );

  const dom = elt(
    "div",
    { class: "cm-find", onkeydown: onKeyDown },
    expandButton,
    elt(
      "div",
      { class: "cm-find-fields" },
      elt(
        "div",
        { class: "cm-find-row" },
        elt(
          "div",
          { class: "cm-find-query cm-find-search" },
          searchField,
          count,
        ),
        elt("div", { class: "cm-find-toggles" }, caseButton, wordButton, regexButton),
      ),
      replaceRow,
    ),
    elt("div", { class: "cm-find-nav" }, prevButton, nextButton, closeButton),
  );

  return {
    dom,
    searchField,
    replaceField,
    count,
    caseButton,
    wordButton,
    regexButton,
    expandButton,
    prevButton,
    nextButton,
    closeButton,
  };
}
