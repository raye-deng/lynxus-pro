export const SIDEBAR_RAIL_WIDTH = 72;
export const SIDEBAR_SNAP_WIDTH = 280; // Minimum pull-open width for the collapsed rail.
export const SIDEBAR_COLLAPSE_WIDTH = 220;
export const SIDEBAR_MIN_COLLAPSE_DRAG = 56;

/** A narrow starting pane is not itself permission to collapse on a small drag. */
export function shouldSnapSidebar(startWidth: number, translation: number): boolean {
  return translation <= -SIDEBAR_MIN_COLLAPSE_DRAG && startWidth + translation <= SIDEBAR_COLLAPSE_WIDTH;
}

export function resizedSidebarWidth(
  startWidth: number,
  translation: number,
  viewportWidth: number,
) {
  "worklet";
  return Math.max(160, Math.min(Math.max(160, viewportWidth - 320), startWidth + translation));
}
