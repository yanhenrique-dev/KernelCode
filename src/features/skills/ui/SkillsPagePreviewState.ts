import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import { useMarkdownMode } from "../../sessions/ui/MarkdownModeToggle";
import { readSkillDocument } from "./SkillsPageData";

/** The open preview, its document, and the focus it borrows while open. */
export function useSkillsPagePreviewState() {
  const { t } = useLocale();
  const previewId = useId();
  const previewOpener = useRef<string | null>(null);
  const previewButtons = useRef(new Map<string, HTMLButtonElement>());
  const filterInput = useRef<HTMLInputElement>(null);
  const closePreview = useRef<HTMLButtonElement>(null);
  const [previewSkill, setPreviewSkill] = useState<DiscoveredSkill | null>(
    null,
  );
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useMarkdownMode(
    `skill:${previewSkill?.path ?? ""}`,
  );
  const previewOpen = previewSkill !== null;

  const onPreview = (
    skill: DiscoveredSkill,
    trigger: "name" | "icon",
  ): void => {
    previewOpener.current = `${trigger}:${skill.path}`;
    if (previewSkill?.path !== skill.path) {
      setPreviewText(null);
      setPreviewError(null);
    }
    setPreviewSkill(skill);
  };

  const registerPreviewButton =
    (key: string) =>
    (button: HTMLButtonElement | null): void => {
      if (button) previewButtons.current.set(key, button);
      else previewButtons.current.delete(key);
    };

  useEffect(() => {
    if (!previewOpen) return;
    // Capture the elements now: a rescan or locale change replaces rows before
    // cleanup runs, and reading the `.current` fields there would focus a node
    // from a different render.
    const previewButtonsAtOpen = previewButtons.current;
    const filterInputAtOpen = filterInput.current;
    closePreview.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      setPreviewSkill(null);
    };
    // Handle body focus after controls, before Settings' window listener.
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // A rescan replaces row elements, so restore by skill and trigger identity.
      const opener = previewButtonsAtOpen.get(previewOpener.current ?? "");
      const target = opener ?? filterInputAtOpen;
      if (target?.isConnected) target.focus();
    };
  }, [previewOpen]);

  useEffect(() => {
    let cancelled = false;
    setPreviewText(null);
    setPreviewError(null);
    if (!previewSkill) return;
    void readSkillDocument(previewSkill.path)
      .then((text) => {
        if (!cancelled) setPreviewText(text);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreviewError(
            t("settings.skills.error.read", {
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [previewSkill, t]);

  return {
    previewId,
    filterInput,
    closePreview,
    previewSkill,
    previewText,
    previewError,
    previewMode,
    setPreviewMode,
    previewOpen,
    onPreview,
    registerPreviewButton,
    close: () => setPreviewSkill(null),
  };
}
