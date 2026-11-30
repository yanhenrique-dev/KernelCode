/**
 * The transcript column's width at both ends of a pane slide.
 *
 * The DOM is already at the final layout when a slide starts: the final
 * column width and the lane it sits in are measurable, but the width it had
 * before the split is not. Reconstruct it from the pane instead of the ratio
 * of the panes alone — a column clamped by its max-width would otherwise
 * shrink in the projection and animate from a width it never had.
 */
export function slideColumnWidths(input: {
  /** The column's rendered width in the final layout. */
  columnNow: number;
  /** The width available to the column (its lane) in the final layout. */
  laneNow: number;
  /** The pane's width in the final layout. */
  paneNow: number;
  /** The pane's width before the split changed. */
  paneOld: number;
  /** The column's max-width, or Infinity when it has none. */
  maxWidth: number;
}): { from: number; to: number } | null {
  const { columnNow, laneNow, paneNow, paneOld, maxWidth } = input;
  if (columnNow <= 0 || laneNow <= 0 || paneNow <= 0 || paneOld <= 0) {
    return null;
  }
  const to = Math.round(columnNow);
  // Whatever the pane spends outside the lane (gutter, split handle) stays the
  // same at both ends; removing it from the old pane gives the old lane.
  const chrome = Math.max(0, paneNow - laneNow);
  const laneOld = Math.max(0, paneOld - chrome);
  const from = Math.round(Math.min(maxWidth, laneOld));
  return Math.abs(from - to) < 1 ? null : { from, to };
}
