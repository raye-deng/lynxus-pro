import { useGT } from "gt-react-native";
import { useEffectEvent, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View, type AccessibilityActionEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { useSidebarResizePreview } from "./sidebar-resize-preview";
import { resizedSidebarWidth } from "./sidebar-width";
import { cn } from "../../lib/cn";
import { useUniwindTheme } from "../../lib/useUniwindTheme";

const ACCESSIBILITY_RESIZE_STEP = 24;

interface WorkspacePaneDividerProps {
  readonly accessibilityLabel: string;
  readonly currentWidth: number;
  readonly androidViewportWidth?: number;
  readonly onAndroidResizeCommit?: (width: number, start: number, delta: number, viewport: number) => void;
  readonly resizeDirection: 1 | -1;
  readonly onResizeStart?: () => void;
  readonly onResizeBy: (delta: number) => void;
  readonly onResizeEnd?: (committed: boolean) => void;
}

export function WorkspacePaneDivider(props: WorkspacePaneDividerProps) {
  const gt = useGT();
  const colors = useUniwindTheme();
  const [dragging, setDragging] = useState(false);
  const handleResizeStart = useEffectEvent(() => {
    setDragging(true);
    props.onResizeStart?.();
  });
  const handleResize = useEffectEvent((translationX: number) => {
    props.onResizeBy(translationX * props.resizeDirection);
  });
  const handleResizeEnd = useEffectEvent((committed: boolean) => {
    setDragging(false);
    props.onResizeEnd?.(committed);
  });
  const preview = useSidebarResizePreview();
  const { currentWidth, resizeDirection, androidViewportWidth, onAndroidResizeCommit } = props;
  const commitAndroidResize = useEffectEvent(
    (width: number, start: number, delta: number, viewport: number) =>
      props.onAndroidResizeCommit?.(width, start, delta, viewport),
  );
  const edge = preview?.androidEdge;
  const active = preview?.androidActive;
  const useNativePreview =
    Platform.OS === "android" &&
    onAndroidResizeCommit !== undefined &&
    androidViewportWidth !== undefined;
  const resizeGesture = useMemo(() => {
    const nativeEdge = useNativePreview ? edge : undefined;
    const nativeActive = useNativePreview ? active : undefined;
    const viewport = androidViewportWidth;
    return Gesture.Pan()
      .activeOffsetX([-4, 4])
      .failOffsetY(useNativePreview ? [-12, 12] : [-24, 24])
      .onStart(() => {
        if (nativeEdge && nativeActive) {
          nativeEdge.value = currentWidth;
          nativeActive.value = true;
        } else runOnJS(handleResizeStart)();
      })
      .onUpdate((event) => {
        if (nativeEdge && viewport !== undefined) {
          nativeEdge.value = resizedSidebarWidth(
            currentWidth,
            event.translationX * resizeDirection,
            viewport,
          );
        } else runOnJS(handleResize)(event.translationX);
      })
      .onFinalize((event, success) => {
        if (nativeEdge && nativeActive && viewport !== undefined) {
          if (success) {
            const delta = event.translationX * resizeDirection;
            runOnJS(commitAndroidResize)(
              resizedSidebarWidth(currentWidth, delta, viewport),
              currentWidth,
              delta,
              viewport,
            );
          }
          nativeActive.value = false;
        } else runOnJS(handleResizeEnd)(success);
      });
    // Effect Events read the latest committed callbacks without rebuilding the gesture on every render.
  }, [active, androidViewportWidth, currentWidth, edge, resizeDirection, useNativePreview]);

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    props.onResizeStart?.();
    if (event.nativeEvent.actionName === "increment") {
      props.onResizeBy(ACCESSIBILITY_RESIZE_STEP);
    } else if (event.nativeEvent.actionName === "decrement") {
      props.onResizeBy(-ACCESSIBILITY_RESIZE_STEP);
    }
    props.onResizeEnd?.(true);
  };

  return (
    <GestureDetector gesture={resizeGesture}>
      <Pressable
        className="relative z-[100] -mx-[24px] w-[48px] self-stretch justify-center"
        style={styles.target}
        accessibilityActions={[
          { name: "increment", label: gt("Make pane wider") },
          { name: "decrement", label: gt("Make pane narrower") },
        ]}
        accessibilityLabel={props.accessibilityLabel}
        accessibilityRole="adjustable"
        accessibilityValue={{
          now: Math.round(props.currentWidth),
          text: gt("{width} points wide", { width: Math.round(props.currentWidth) }),
        }}
        onAccessibilityAction={handleAccessibilityAction}
      >
        <View
          className={cn(
            "h-full self-center bg-border opacity-70",
            dragging ? "w-0.5 bg-primary opacity-100" : "w-px",
          )}
          style={[
            styles.line,
            { backgroundColor: colors["--color-border"] },
            dragging && styles.activeLine,
          ]}
        />
        <View
          pointerEvents="none"
          className={dragging ? "bg-primary" : "bg-muted-foreground"}
          style={[styles.grip, { backgroundColor: colors["--color-primary"] }]}
        />
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  target: {
    width: 48,
    flexShrink: 0,
    marginHorizontal: -24,
    alignSelf: "stretch",
    justifyContent: "center",
    zIndex: 100,
    elevation: 10,
  },
  line: {
    alignSelf: "center",
    height: "100%",
    width: StyleSheet.hairlineWidth,
  },
  activeLine: {
    width: 2,
  },
  grip: {
    position: "absolute",
    alignSelf: "center",
    width: 4,
    height: 40,
    borderRadius: 2,
  },
});
