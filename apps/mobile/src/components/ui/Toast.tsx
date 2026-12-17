import { useGT } from "gt-react-native";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  AppState,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
  LinearTransition,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  withDelay,
} from "react-native-reanimated";
import { OverlayPortal } from "./OverlayPortal";
import { AppText } from "./AppText";
import { AppActivityIndicator } from "./AppActivityIndicator";
import { SymbolView } from "./AppSymbol";
import { createToastQueue } from "./toast-queue";
import { TOAST_ISLAND, TOAST_ISLAND_COLORS, toastIslandGeometry } from "./toast-island";

export type ToastProps = {
  readonly message: string;
  readonly description?: string;
  readonly singleLine?: boolean;
  readonly tone?: "default" | "success" | "danger";
  readonly busy?: boolean;
  readonly onVisibleChange?: (visible: boolean) => void;
  readonly action?: { readonly label: string; readonly onPress: () => void };
} & (
  | { readonly dismissMode: "swipe"; readonly onDismiss: () => void }
  | { readonly dismissMode?: "button"; readonly onDismiss?: () => void }
);

const toastQueue = createToastQueue();
let nextToastId = 0;

export function Toast(props: ToastProps) {
  const [id] = useState(() => ++nextToastId);
  const snapshot = useSyncExternalStore(
    toastQueue.subscribe,
    toastQueue.getSnapshot,
    toastQueue.getSnapshot,
  );
  const actionable = props.action !== undefined;
  const message = `${props.tone ?? "default"}:${props.message}:${props.description ?? ""}`;
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- registers this notice with the global native notification queue while its source is mounted
  useEffect(() => toastQueue.register(id, message, actionable), [id, message, actionable]);
  const onVisibleChange = props.onVisibleChange;
  const visible = snapshot.id === id;
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- pauses the source notice's expiry while queued or while the native app is inactive
  useEffect(() => {
    const update = (state: string | null | undefined) =>
      onVisibleChange?.(visible && state === "active");
    update(AppState.currentState);
    const subscription = AppState.addEventListener("change", update);
    return () => {
      subscription.remove();
      onVisibleChange?.(false);
    };
  }, [onVisibleChange, visible]);
  if (!visible) return null;
  return (
    <OverlayPortal>
      <IslandToast
        {...props}
        position={snapshot.position}
        total={snapshot.total}
        onDismiss={() => {
          toastQueue.remove(id);
          props.onDismiss?.();
        }}
      />
    </OverlayPortal>
  );
}

function IslandToast(props: ToastProps & { readonly position: number; readonly total: number }) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const island = Platform.OS === "ios" && insets.top >= 51;
  const width = Math.min(
    windowWidth - 32,
    island ? TOAST_ISLAND.islandWidth : TOAST_ISLAND.capsuleWidth,
  );
  const [height, setHeight] = useState(80);
  const [dismissed, setDismissed] = useState(false);
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const duration = island ? TOAST_ISLAND.islandDuration : TOAST_ISLAND.capsuleDuration;
  const color =
    props.tone === "danger"
      ? "#ef4444"
      : props.tone === "success"
        ? "#22c55e"
        : TOAST_ISLAND_COLORS.accent;
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- animates the native overlay's entry and announces its message to assistive technology
  useEffect(() => {
    progress.set(
      withTiming(1, { duration, easing: Easing.linear, reduceMotion: ReduceMotion.System }),
    );
    AccessibilityInfo.announceForAccessibility(props.message);
  }, [duration, progress, props.message]);
  const dismiss = () => {
    setDismissed(true);
    props.onDismiss?.();
  };
  const gesture = usePanGesture({
    activeOffsetY: [-10, 10],
    onDeactivate: (event) => {
      if (!event.canceled && (event.velocityY < -100 || event.translationY < -24))
        runOnJS(dismiss)();
    },
  });
  const clip = useAnimatedStyle(() => {
    const geometry = toastIslandGeometry(progress.value, width, height);
    return island
      ? { width: geometry.width, height: geometry.height, borderRadius: geometry.radius }
      : {
          width,
          height,
          borderRadius: 20,
          opacity: progress.value,
          transform: [
            { perspective: 1000 },
            { translateY: (1 - progress.value) * 10 },
            { rotateX: `${(1 - progress.value) * -0.14}rad` },
            { rotateZ: `${(1 - progress.value) * -0.06}rad` },
          ],
        };
  });
  const contentPosition = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: island
          ? -(width - toastIslandGeometry(progress.value, width, height).width) / 2
          : 0,
      },
    ],
  }));
  if (dismissed) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: island ? 11 : insets.top + 12,
        left: 16,
        right: 16,
        alignItems: "center",
        zIndex: 1000,
      }}
    >
      <GestureDetector gesture={gesture}>
        <Animated.View
          exiting={() => {
            "worklet";
            const exitDuration = reduceMotion ? 0 : duration;
            return {
              initialValues: { width, height, borderRadius: island ? 32 : 20, opacity: 1 },
              animations: island
                ? {
                    height: withTiming(Math.min(37, height), {
                      duration: exitDuration * 0.55,
                      easing: Easing.inOut(Easing.cubic),
                    }),
                    width: withDelay(
                      exitDuration * 0.55,
                      withTiming(Math.min(126, width), {
                        duration: exitDuration * 0.45,
                        easing: Easing.in(Easing.cubic),
                      }),
                    ),
                    borderRadius: withTiming(18.5, { duration: exitDuration * 0.55 }),
                  }
                : {
                    opacity: withTiming(0, { duration: exitDuration }),
                    transform: [
                      {
                        translateY: withTiming(reduceMotion ? 0 : -14, { duration: exitDuration }),
                      },
                    ],
                  },
            };
          }}
          layout={LinearTransition.duration(duration).reduceMotion(ReduceMotion.System)}
          style={[
            {
              overflow: "hidden",
              backgroundColor: island ? "#000000" : TOAST_ISLAND_COLORS.background,
              borderWidth: island ? 0 : 0.6,
              borderColor: TOAST_ISLAND_COLORS.border,
            },
            clip,
          ]}
        >
          <Animated.View style={contentPosition}>
            <Pressable
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              accessibilityLabel={[props.message, props.description].filter(Boolean).join(". ")}
              accessibilityActions={[{ name: "dismiss", label: gt("Dismiss message") }]}
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === "dismiss") dismiss();
              }}
              onAccessibilityEscape={dismiss}
              onLongPress={dismiss}
              onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
              style={{
                width,
                minHeight: 44,
                paddingTop: island ? insets.top - 11 : 4,
                paddingBottom: island ? 8 : 4,
                paddingHorizontal: island ? 16 : 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  backgroundColor: color,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {props.busy ? (
                  <AppActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <SymbolView
                    name={
                      props.tone === "danger"
                        ? "xmark"
                        : props.tone === "success"
                          ? "checkmark"
                          : "info.circle"
                    }
                    size={14}
                    tintColor="#ffffff"
                  />
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText
                  numberOfLines={2}
                  style={{
                    color: TOAST_ISLAND_COLORS.foreground,
                    fontSize: island ? 12.5 : 11.5,
                    lineHeight: 17,
                    fontWeight: "500",
                  }}
                >
                  {props.message}
                </AppText>
                {props.description ? (
                  <AppText
                    numberOfLines={2}
                    style={{ color: TOAST_ISLAND_COLORS.secondary, fontSize: 11.5, lineHeight: 16 }}
                  >
                    {props.description}
                  </AppText>
                ) : null}
              </View>
              {props.total > 1 ? (
                <AppText style={{ color: TOAST_ISLAND_COLORS.secondary, fontSize: 10.5 }}>
                  {props.position}/{props.total}
                </AppText>
              ) : null}
              {props.action ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    dismiss();
                    props.action?.onPress();
                  }}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    justifyContent: "center",
                    paddingHorizontal: 8,
                  }}
                >
                  <AppText
                    style={{
                      color: island ? "#ffffff" : TOAST_ISLAND_COLORS.action,
                      fontSize: 12.5,
                    }}
                  >
                    {props.action.label}
                  </AppText>
                </Pressable>
              ) : null}
              {props.onDismiss && props.dismissMode !== "swipe" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={gt("Dismiss message")}
                  onPress={dismiss}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <SymbolView name="xmark" size={18} tintColor="#b8bdc6" />
                </Pressable>
              ) : null}
            </Pressable>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
