export type AndroidSessionStatus = "working" | "waiting" | "settled" | "failed" | "idle";

export function androidSessionStatus(status: string, settled: boolean, unseenCompletion = false): AndroidSessionStatus {
  if (status === "working") return "working";
  if (status === "failed") return "failed";
  if (status !== "ready") return "waiting";
  return settled || unseenCompletion ? "settled" : "idle";
}

export const ANDROID_STATUS_TONES = {
  light: { working: "#2F68CB", waiting: "#A05B14", settled: "#1D795F", failed: "#B43154", idle: "#66758B" },
  dark: { working: "#83B5FF", waiting: "#FFC180", settled: "#80DAB6", failed: "#FFA1BA", idle: "#A7B7CF" },
} as const;
