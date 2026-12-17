import type { PullRequestChangeBreakdown } from "@lynxus-pro/contracts";
import { summarizeChangedFiles } from "@lynxus-pro/shared/changedFileKind";
import type { ProviderFileStats } from "@lynxus-pro/source-control-core/server/PullRequestProvider";

export function toChangeBreakdown(stats: ProviderFileStats): PullRequestChangeBreakdown {
  if (stats.truncated) return null;
  return summarizeChangedFiles(stats.files);
}
