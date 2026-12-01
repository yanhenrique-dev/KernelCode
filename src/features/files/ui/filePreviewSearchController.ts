import { keybindingPressed } from "../../settings/model/settings";

export type PreviewSearchController = {
  root: () => HTMLElement | null;
  active: () => boolean;
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  next: () => void;
  previous: () => void;
};

const controllers = new Set<PreviewSearchController>();

export function registerPreviewSearchController(
  controller: PreviewSearchController,
): () => void {
  controllers.add(controller);
  return () => {
    controllers.delete(controller);
  };
}

export function handleFilePreviewFindKey(event: KeyboardEvent): boolean {
  if (event.isComposing) return false;
  const controller = activeController();
  if (!controller) return false;

  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  const defaultFind = mod && !event.altKey && !event.shiftKey && key === "f";
  if (defaultFind && !keybindingPressed("Editor: Find", event, true)) {
    event.preventDefault();
    return true;
  }
  if (keybindingPressed("Editor: Find", event, defaultFind)) {
    event.preventDefault();
    controller.open();
    return true;
  }
  if (
    controller.isOpen() &&
    (event.key === "F3" || (mod && !event.altKey && key === "g"))
  ) {
    event.preventDefault();
    (event.shiftKey ? controller.previous : controller.next)();
    return true;
  }
  if (controller.isOpen() && event.key === "Escape") {
    event.preventDefault();
    controller.close();
    return true;
  }
  return false;
}

export function openFindInActiveFilePreview(): boolean {
  const controller = activeController();
  if (!controller) return false;
  controller.open();
  return true;
}

function activeController(): PreviewSearchController | null {
  const ordered = [...controllers];
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const controller = ordered[index];
    const root = controller.root();
    if (
      controller.active() &&
      root &&
      !root.closest(".hidden, .invisible, [hidden], [aria-hidden='true']")
    ) {
      return controller;
    }
  }
  return null;
}
