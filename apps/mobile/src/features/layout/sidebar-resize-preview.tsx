import { createContext, use, useState, type ReactNode } from "react";
import { Animated, Platform, StyleSheet, View } from "react-native";
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

export interface SidebarResizePreview {
  readonly begin: (width: number) => void;
  readonly move: (width: number) => void;
  readonly end: () => void;
  readonly androidEdge: SharedValue<number>;
  readonly androidActive: SharedValue<boolean>;
}

const SidebarResizeContext = createContext<SidebarResizePreview | null>(null);
export const useSidebarResizePreview = () => use(SidebarResizeContext);

export function useSidebarResizeMask(background: string, sidebar: string, line: string) {
  // Keep the mounted panes at their settled widths; only the blank mask moves during a drag.
  const [active, setActive] = useState(false);
  const androidEdge = useSharedValue(0);
  const androidActive = useSharedValue(false);
  const previewStyle = useAnimatedStyle(() => ({
    opacity: androidActive.value ? 1 : 0,
    transform: [{ translateX: androidEdge.value }],
  }));
  const [edge] = useState(() => new Animated.Value(0));
  const [controller] = useState<SidebarResizePreview>(() => ({
    androidEdge,
    androidActive,
    begin: (width) => {
      if (Platform.OS === "android") {
        androidEdge.value = width;
        androidActive.value = true;
      } else {
        edge.setValue(width);
        setActive(true);
      }
    },
    move: (width) => {
      if (Platform.OS === "android") androidEdge.value = width;
      else edge.setValue(width);
    },
    end: () => {
      if (Platform.OS === "android") androidActive.value = false;
      else setActive(false);
    },
  }));
  return {
    controller,
    mask:
      Platform.OS === "android" ? (
        <Reanimated.View
          testID="sidebar-resize-indicator"
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={[
            {
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: 2,
              zIndex: 10000,
              elevation: 24,
              backgroundColor: line,
              justifyContent: "center",
            },
            previewStyle,
          ]}
        >
          <View
            style={{ width: 4, height: 40, borderRadius: 2, backgroundColor: line, marginLeft: -1 }}
          />
        </Reanimated.View>
      ) : active ? (
        <View
          testID="sidebar-resize-mask"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: background, zIndex: 10000, elevation: 24 },
          ]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { right: undefined, width: edge, backgroundColor: sidebar },
            ]}
          />
          <Animated.View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: edge,
              width: 2,
              backgroundColor: line,
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: 4,
                height: 40,
                borderRadius: 2,
                backgroundColor: line,
                marginLeft: -1,
              }}
            />
          </Animated.View>
        </View>
      ) : null,
  };
}

export function SidebarResizePreviewProvider(props: {
  readonly children: ReactNode;
  readonly background: string;
  readonly sidebar: string;
  readonly line: string;
}) {
  const { controller, mask } = useSidebarResizeMask(props.background, props.sidebar, props.line);
  return (
    <SidebarResizeContext value={controller}>
      <View style={{ flex: 1 }}>
        {props.children}
        {mask}
      </View>
    </SidebarResizeContext>
  );
}
