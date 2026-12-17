export const TOAST_ISLAND_COLORS = {
  background: "#101214",
  border: "#45484c",
  foreground: "#f3f5fa",
  secondary: "#b8bdc6",
  accent: "#6c5ce7",
  action: "#beb5ff",
} as const;

export const TOAST_ISLAND = {
  compactWidth: 126,
  compactHeight: 37,
  islandWidth: 320,
  capsuleWidth: 360,
  islandTop: 11,
  capsuleGap: 12,
  islandDuration: 360,
  capsuleDuration: 280,
} as const;

export function toastIslandGeometry(progress: number, width: number, height: number) {
  "worklet";
  const widthProgress = Math.min(1, Math.max(0, progress / 0.45));
  const heightProgress = Math.min(1, Math.max(0, (progress - 0.45) / 0.55));
  const widthEase = 1 - (1 - widthProgress) ** 3;
  const heightEase =
    heightProgress < 0.5 ? 4 * heightProgress ** 3 : 1 - (-2 * heightProgress + 2) ** 3 / 2;
  return {
    width: Math.min(126, width) + (width - Math.min(126, width)) * widthEase,
    height: Math.min(37, height) + (height - Math.min(37, height)) * heightEase,
    radius: 18.5 + (32 - 18.5) * heightEase,
  };
}
