import {
  WORKSPACE_ACTION_PATHS,
  WORKSPACE_ACTION_STROKE_WIDTH,
} from "@lynxus-pro/shared/workspaceActionIcons";
import type { SymbolViewProps } from "expo-symbols";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

const WORKSPACE_ACTION_BY_SYMBOL = {
  "plus.square.on.square": "newThread",
  magnifyingglass: "search",
  "sidebar.left": "sidebar",
  "checkmark.rectangle": "review",
  terminal: "terminal",
  paperclip: "attach",
  "arrow.up": "send",
} satisfies Record<string, keyof typeof WORKSPACE_ACTION_PATHS>;

export type WorkspaceActionSymbolName = keyof typeof WORKSPACE_ACTION_BY_SYMBOL;

export function isWorkspaceActionSymbol(name: string): name is WorkspaceActionSymbolName {
  return Object.hasOwn(WORKSPACE_ACTION_BY_SYMBOL, name);
}

export function WorkspaceActionSymbol({
  name,
  size = 24,
  tintColor = "currentColor",
  accessibilityLabel,
  style,
  testID,
}: Pick<SymbolViewProps, "size" | "tintColor" | "accessibilityLabel" | "style" | "testID"> & {
  readonly name: WorkspaceActionSymbolName;
}) {
  const transformed = StyleSheet.flatten(style)?.transform !== undefined;
  const icon = (
    <Svg
      accessibilityLabel={accessibilityLabel}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={tintColor}
      strokeWidth={WORKSPACE_ACTION_STROKE_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={transformed ? undefined : style}
      testID={testID}
    >
      {WORKSPACE_ACTION_PATHS[WORKSPACE_ACTION_BY_SYMBOL[name]].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
  return transformed ? <View style={style}>{icon}</View> : icon;
}
