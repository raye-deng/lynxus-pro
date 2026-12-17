import { memo } from "react";
import { View } from "react-native";
import { flattenThemeColor, isDarkThemeColor, themeAccentWithContrast } from "../../../lib/mobileTheme";
import { ANDROID_STATUS_TONES, type AndroidSessionStatus } from "./android-session-status";

const colors = new Map<string, string>();
function dotColor(status: AndroidSessionStatus, surface: string, fallback: string) {
  const background = flattenThemeColor(surface, fallback);
  const scheme = isDarkThemeColor(background) ? "dark" : "light";
  const key = `${status}:${background}`;
  const previous = colors.get(key);
  if (previous !== undefined) return previous;
  const value = themeAccentWithContrast(ANDROID_STATUS_TONES[scheme][status], [background], 3.15);
  if (colors.size >= 80) colors.clear();
  colors.set(key, value);
  return value;
}

export const AndroidSessionStatusDot = memo(function AndroidSessionStatusDot(props: {
  readonly status: AndroidSessionStatus;
  readonly surface: string;
  readonly fallback: string;
  readonly compact?: boolean;
}) {
  if (props.status !== "working") return null;

  return (
    <View
      testID="android-session-status-dot"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        position: "absolute", right: props.compact ? 5 : 10, top: props.compact ? 5 : 10,
        width: 8, height: 8, borderRadius: 4,
        backgroundColor: dotColor(props.status, props.surface, props.fallback),
      }}
    />
  );
});
