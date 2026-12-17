import { describe, expect, it } from "vite-plus/test";
import { localNoticeForChange, type LocalNoticeSnapshot } from "./localNotificationEvents";

const since = Date.parse("2026-12-08T09:00:00Z");
const running: LocalNoticeSnapshot = {
  runId: "run-1", runStatus: "running", completedAt: null, needsApproval: false, needsInput: false,
};
const done = { ...running, runStatus: "completed", completedAt: new Date(since + 50).toISOString() };

describe("local agent notices", () => {
  it("baselines existing history and deduplicates completion", () => {
    expect(localNoticeForChange(undefined, done, since)).toBeNull();
    expect(localNoticeForChange(running, done, since)).toBe("completed");
    expect(localNoticeForChange(done, done, since)).toBeNull();
  });
  it("handles new approval, input and failure without notifying repeatedly", () => {
    const approval = { ...running, needsApproval: true };
    expect(localNoticeForChange(running, approval, since)).toBe("approval");
    expect(localNoticeForChange(approval, approval, since)).toBeNull();
    expect(localNoticeForChange(running, { ...running, needsInput: true }, since)).toBe("input");
    expect(localNoticeForChange(running, { ...done, runStatus: "failed" }, since)).toBe("failed");
  });
  it("accepts a fresh short run but rejects older terminal snapshots", () => {
    expect(localNoticeForChange(done, { ...done, runId: "run-2" }, since)).toBe("completed");
    expect(localNoticeForChange(done, { ...done, runId: "old", completedAt: new Date(since - 1).toISOString() }, since)).toBeNull();
    expect(localNoticeForChange(running, { ...done, runStatus: "cancelled" }, since)).toBeNull();
  });
});
