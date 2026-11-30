const SECTIONS_KEY = "kernelcode.modelPickerSections";

/** No saved state yet = no preference, so defaults decide what starts open. */
export function loadOpenModelSections(): Set<string> | null {
  try {
    const raw = localStorage.getItem(SECTIONS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.filter(
      (item): item is string => typeof item === "string" && item !== "",
    );
    return new Set(ids);
  } catch {
    return null;
  }
}

export function saveOpenModelSections(open: Set<string>): void {
  try {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify([...open]));
  } catch {
    // private mode / quota
  }
}
