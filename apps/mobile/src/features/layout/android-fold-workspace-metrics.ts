import { deriveLayout, type Layout } from "../../lib/layout";

export interface AndroidWorkspaceMeasurement {
  readonly windowWidth: number;
  readonly width: number;
}

/** A pre-fold measurement is not valid for the new native window width. */
export function androidWorkspaceViewportWidth(
  windowWidth: number,
  measurement: AndroidWorkspaceMeasurement | null,
) {
  return measurement && measurement.windowWidth === windowWidth
    ? Math.min(windowWidth, measurement.width)
    : windowWidth;
}

/**
 * Android's medium portrait placement was rendered inline, not as an overlay:
 * a cover display scaled into that width class got both list and detail. Also
 * check the shape so an unusually high-dp cover does not masquerade as a tablet.
 * The unfolded inner display can be portrait too, but is substantially wider.
 */
const COMPACT_COVER_LAYOUT: Layout = {
  variant: "compact",
  usesSplitView: false,
  listPaneWidth: null,
  shellPadding: 0,
};

export function deriveAndroidWorkspaceLayout(width: number, height: number): Layout {
  const coverSizedPortrait = width < height && (width < 720 || width / height < 0.58);
  return coverSizedPortrait ? COMPACT_COVER_LAYOUT : deriveLayout({ width, height });
}
