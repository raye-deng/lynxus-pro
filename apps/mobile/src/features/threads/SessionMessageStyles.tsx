import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

export const sessionAssistantBubble =
  "rounded-[13px] rounded-tl-sm border border-border-subtle bg-grouped-card px-3 py-2.5";

export const SESSION_BUBBLE = {
  light: ["#3454bc", "#6745c1"],
  dark: ["#3d49a3", "#613b9b"],
} as const;

export function SessionAccentBubble({ appearance }: { readonly appearance: "light" | "dark" }) {
  const id = `session-bubble-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [from, to] = SESSION_BUBBLE[appearance];
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={from} />
            <Stop offset="100%" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
