export interface LocalNoticeSnapshot {
  readonly runId: string | null;
  readonly runStatus: string | null;
  readonly completedAt: string | null;
  readonly needsApproval: boolean;
  readonly needsInput: boolean;
}

export type LocalNotice = "approval" | "input" | "completed" | "failed";

/** No alerts when restoring cached history or reintroducing a previously absent row. */
export function localNoticeForChange(
  previous: LocalNoticeSnapshot | undefined,
  current: LocalNoticeSnapshot,
  since: number,
): LocalNotice | null {
  if (!previous) return null;
  if (current.needsApproval && !previous.needsApproval) return "approval";
  if (current.needsInput && !previous.needsInput) return "input";
  if (current.runStatus !== "completed" && current.runStatus !== "failed") return null;
  if (!current.runId || !current.completedAt) return null;
  if (previous.runId === current.runId) {
    return previous.runStatus === "completed" || previous.runStatus === "failed"
      ? null
      : current.runStatus;
  }
  // A short run can start and finish between two shell updates. Reject old terminal snapshots.
  return Date.parse(current.completedAt) >= since ? current.runStatus : null;
}

/** Keep the title readable and bounded; no message body or routing ID fallback. */
export function localAgentNoticeBody(title: string | undefined, fallback: string): string {
  const normalized = title?.replace(/\s+/gu, " ").trim();
  if (!normalized) return fallback;
  const characters = Array.from(normalized);
  return characters.length <= 120 ? normalized : `${characters.slice(0, 119).join("")}…`;
}
