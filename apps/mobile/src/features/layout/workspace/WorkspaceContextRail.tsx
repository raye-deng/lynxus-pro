import { AndroidSessionStatusDot } from "./AndroidSessionStatusDot";
import type { AndroidSessionStatus } from "./android-session-status";
import { useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { useToolbarLayout } from "../../../components/ui/useToolbarLayout";
import { SymbolView } from "../../../components/ui/AppSymbol";
import type { ProjectIconColor } from "@lynxus-pro/contracts";
import { androidSessionBadgeColors } from "../../../lib/android-session-badge-colors";
import { useSidebarResizePreview } from "../sidebar-resize-preview";
import { SIDEBAR_RAIL_WIDTH } from "../sidebar-width";
import { COMPACT_SESSION_ROW_HEIGHT, compactSessionAnchorIndex } from "./compact-session-rail";

let lastVisibleSessionId: string | null = null;

import type { workspaceRailColors } from "./android-workspace-navigation-colors";

export interface WorkspaceRailItem {
  readonly id: string;
  readonly label: string;
  readonly initials: string;
  readonly tone: ProjectIconColor;
  readonly status: AndroidSessionStatus;
  readonly statusLabel: string | undefined;
  readonly kind: "session";
}

export function WorkspaceContextRail(props: {
  readonly colors: ReturnType<typeof workspaceRailColors>;
  readonly dark: boolean;
  readonly items: readonly WorkspaceRailItem[];
  readonly selectedId: string | null;
  readonly expandLabel: string;
  readonly dismissPreviewLabel: string;
  readonly viewportWidth: number;
  readonly onRequestOlder: (() => void) | undefined;
  readonly retryOlder: (() => void) | undefined;
  readonly retryOlderLabel: string;
  readonly topInset?: number;
  readonly bottomInset?: number;
  readonly footer: readonly {
    id: string;
    label: string;
    icon: ReactNode;
    onPress: () => void;
    disabled?: boolean;
  }[];
  readonly onPullOpen: (translation: number) => void;
  readonly onDragStart: () => void;
  readonly onDragMove: (translation: number) => void;
  readonly onDragEnd: () => void;
  readonly onExpand: () => void;
  readonly onSelect: (item: WorkspaceRailItem) => void;
}) {
  const { colors } = props;
  const toolbar = useToolbarLayout();
  const android = Platform.OS === "android";
  const headerPadding = android ? toolbar.paddingTop : (props.topInset ?? 0) + 12;
  const selectedStyle = { backgroundColor: colors.indicatorColor };
  const [initialIndex] = useState(() =>
    compactSessionAnchorIndex(props.items, lastVisibleSessionId),
  );
  const [preview, setPreview] = useState<{ label: string; top: number } | null>(null);
  const { height } = useWindowDimensions();
  const activeScrollOffset = useRef(initialIndex * COMPACT_SESSION_ROW_HEIGHT);
  const rememberScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.y;
    activeScrollOffset.current = offset;
    const index = Math.max(0, Math.floor(offset / COMPACT_SESSION_ROW_HEIGHT));
    lastVisibleSessionId = props.items[index]?.id ?? lastVisibleSessionId;
  };
  const pullOpen = useEffectEvent((delta: number) => props.onPullOpen(delta));
  const dragStart = useEffectEvent(() => props.onDragStart());
  const dragMove = useEffectEvent((delta: number) => props.onDragMove(delta));
  const dragEnd = useEffectEvent(() => props.onDragEnd());
  const previewDrag = useSidebarResizePreview();
  const edge = previewDrag?.androidEdge;
  const active = previewDrag?.androidActive;
  const { viewportWidth } = props;
  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX(4)
        .failOffsetY([-12, 12])
        .onStart(() => {
          if (edge && active) {
            edge.value = SIDEBAR_RAIL_WIDTH;
            active.value = true;
          } else runOnJS(dragStart)();
        })
        .onUpdate(({ translationX }) => {
          const delta = Math.max(0, translationX);
          if (edge) {
            edge.value = Math.max(
              SIDEBAR_RAIL_WIDTH,
              Math.min(viewportWidth - 320, SIDEBAR_RAIL_WIDTH + delta),
            );
          } else runOnJS(dragMove)(delta);
        })
        .onFinalize(({ translationX }, success) => {
          if (success && translationX >= 24) runOnJS(pullOpen)(translationX);
          if (active) active.value = false;
          else runOnJS(dragEnd)();
        }),
    [active, edge, viewportWidth],
  );
  return (
    <View
      testID="mobile-context-rail"
      style={[styles.root, { backgroundColor: colors.containerColor, paddingTop: headerPadding }]}
    >
      <View style={android && { height: toolbar.height, justifyContent: "center" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.expandLabel}
          onPress={props.onExpand}
          style={({ pressed }) => [styles.button, pressed && selectedStyle]}
        >
          <SymbolView name="sidebar.left" size={22} tintColor={colors.selectedColor} />
        </Pressable>
      </View>
      <View style={[styles.rule, selectedStyle]} />
      <FlatList
        style={styles.scroll}
        data={props.items}
        extraData={props.selectedId}
        keyExtractor={(item) => item.id}
        initialScrollIndex={initialIndex > 0 ? initialIndex : undefined}
        getItemLayout={(_, index) => ({
          index,
          length: COMPACT_SESSION_ROW_HEIGHT,
          offset: COMPACT_SESSION_ROW_HEIGHT * index,
        })}
        showsVerticalScrollIndicator
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={5}
        onScroll={rememberScroll}
        onEndReached={props.onRequestOlder}
        onEndReachedThreshold={0.35}
        ListFooterComponent={
          props.retryOlder ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={props.retryOlderLabel}
              onPress={props.retryOlder}
              style={[styles.button, styles.retry, { backgroundColor: colors.tileColor }]}
            >
              <Text style={{ color: colors.tileForeground }}>↻</Text>
            </Pressable>
          ) : undefined
        }
        scrollEventThrottle={64}
        renderItem={({ item, index }) => {
          const selected = props.selectedId === item.id;
          const badge = androidSessionBadgeColors(item.tone, props.dark);
          return (
            <View style={styles.itemSlot}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  item.statusLabel ? `${item.label}, ${item.statusLabel}` : item.label
                }
                accessibilityState={{ selected }}
                onPress={() => props.onSelect(item)}
                onLongPress={() =>
                  setPreview({
                    label: item.statusLabel ? `${item.label} · ${item.statusLabel}` : item.label,
                    top: Math.min(
                      Math.max(
                        24,
                        (props.topInset ?? 0) +
                          94 +
                          index * COMPACT_SESSION_ROW_HEIGHT -
                          activeScrollOffset.current,
                      ),
                      Math.max(24, height - 120),
                    ),
                  })
                }
                style={({ pressed }) => [
                  styles.button,
                  styles.tile,
                  { backgroundColor: colors.tileColor, borderColor: colors.tileColor },
                  (pressed || selected) && selectedStyle,
                  selected && { borderColor: colors.selectionAccent },
                ]}
              >
                {selected ? (
                  <View style={[styles.marker, { backgroundColor: colors.selectionAccent }]} />
                ) : null}
                <View style={[styles.monogram, { backgroundColor: badge.backgroundColor }]}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.initials, { color: badge.color }]}>
                    {item.initials}
                  </Text>
                </View>
                <AndroidSessionStatusDot compact
                  status={item.status}
                  surface={selected ? colors.indicatorColor : colors.tileColor}
                  fallback={colors.containerColor}
                />
              </Pressable>
            </View>
          );
        }}
      />
      {preview ? (
        <Modal transparent animationType="none" onRequestClose={() => setPreview(null)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.dismissPreviewLabel}
            style={StyleSheet.absoluteFill}
            onPress={() => setPreview(null)}
          >
            <View
              pointerEvents="none"
              style={[styles.preview, { top: preview.top, backgroundColor: colors.selectedColor }]}
            >
              <Text style={{ color: colors.containerColor }} numberOfLines={3}>
                {preview.label}
              </Text>
            </View>
          </Pressable>
        </Modal>
      ) : null}
      <View style={[styles.footer, { paddingBottom: Math.max(props.bottomInset ?? 0, 12) }]}>
        {props.footer.map((action) => (
          <Pressable
            key={action.id}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            disabled={action.disabled}
            accessibilityState={{ disabled: action.disabled }}
            onPress={action.onPress}
            style={[
              styles.button,
              action.id === "create" && styles.create,
              action.id === "create" && { backgroundColor: colors.createColor },
              action.disabled && { opacity: 0.5 },
            ]}
          >
            {action.icon}
          </Pressable>
        ))}
      </View>
      <GestureDetector gesture={dragGesture}>
        <View testID="mobile-rail-drag-handle" style={styles.dragTarget}>
          <Pressable
            onPress={props.onExpand}
            accessibilityRole="button"
            accessibilityLabel={props.expandLabel}
            hitSlop={{ left: 7, top: 4, bottom: 4, right: 4 }}
            style={[styles.dragGrip, { backgroundColor: colors.unselectedColor }]}
          />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    height: "100%",
    width: SIDEBAR_RAIL_WIDTH,
    alignItems: "center",
    gap: 10,
  },
  scroll: { flex: 1, width: "100%" },
  footer: { alignItems: "center", gap: 8, paddingTop: 12 },
  create: { width: 52, height: 52, borderRadius: 26 },
  dragTarget: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: 12,
    justifyContent: "center",
    alignItems: "flex-end",
    zIndex: 100,
  },
  dragGrip: {
    width: 4,
    height: 40,
    borderRadius: 2,
    marginRight: 2,
  },
  itemSlot: { alignItems: "center", height: COMPACT_SESSION_ROW_HEIGHT },
  tile: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  marker: { position: "absolute", left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  retry: { alignSelf: "center", marginBottom: 6 },
  monogram: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  initials: { fontSize: 14, fontWeight: "700", includeFontPadding: false },
  preview: {
    position: "absolute",
    left: SIDEBAR_RAIL_WIDTH + 8,
    right: 20,
    maxWidth: 240,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  button: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },

  rule: { height: 1, width: 28, marginVertical: 6 },
});
