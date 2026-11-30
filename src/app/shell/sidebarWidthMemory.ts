/** The sidebar width carried across mounts, outside the component tree. */
let width: number | null = null;

export function readSidebarWidth(fallback: number): number {
  return width ?? fallback;
}

export function rememberSidebarWidth(next: number): void {
  width = next;
}
