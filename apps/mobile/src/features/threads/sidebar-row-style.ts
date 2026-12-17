import type { ViewStyle } from "react-native";

export const SIDEBAR_SESSION_ROW_STYLE = {
  borderRadius: 0,
  paddingHorizontal: 16,
  paddingVertical: 14,
  minHeight: 80,
  borderBottomWidth: 0.5,
} satisfies ViewStyle;

export const SIDEBAR_SESSION_CONTAINER_STYLE = {
  borderRadius: 0,
  overflow: "hidden",
  marginHorizontal: 0,
  marginVertical: 0,
} satisfies ViewStyle;

export const SIDEBAR_SESSION_TITLE_STYLE = { fontSize: 14, lineHeight: 21 };
