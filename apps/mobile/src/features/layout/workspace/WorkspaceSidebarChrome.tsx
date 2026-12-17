import type { ReactNode } from "react";
import { Image, type ImageSourcePropType, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { AndroidSessionBrand } from "../../../components/AndroidSessionBrand";

export interface SidebarAction {
  readonly id: string;
  readonly label: string;
  readonly icon: ReactNode;
}

export interface SidebarPalette {
  readonly background: string;
  readonly foreground: string;
  readonly border: string;
  readonly accent: string;
  readonly accentForeground: string;
}

/** Native and browser review share the same sidebar geometry and action placement. */
export function WorkspaceSidebarChrome(props: {
  readonly headerAction: ReactNode;
  readonly brandImage: ImageSourcePropType;
  readonly newThreadLabel: string;
  readonly newThreadIcon: ReactNode;
  readonly tabs: readonly SidebarAction[];
  readonly footer: readonly SidebarAction[];
  readonly selectedTab: string;
  readonly palette: SidebarPalette;
  readonly bottomInset: number;
  readonly topInset?: number;
  readonly disabled?: boolean;
  readonly onNewThread: () => void;
  readonly onSelect: (id: string) => void;
  readonly children: ReactNode;
}) {
  const colors = props.palette;
  const footerAction = (action: SidebarAction) => (
    <Pressable
      key={action.id}
      accessibilityRole="button"
      onPress={() => props.onSelect(action.id)}
      style={styles.footerAction}
    >
      {action.icon}
      <Text numberOfLines={1} style={[styles.actionLabel, { color: colors.foreground }]}>
        {action.label}
      </Text>
    </Pressable>
  );
  return (
    <View
      testID="mobile-session-sidebar"
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <View style={[styles.header, { paddingTop: 16 + (props.topInset ?? 0) }]}>
        <View style={styles.brandRow} accessibilityRole="header">
          {Platform.OS === "android" ? (
            <AndroidSessionBrand color={colors.foreground} size={24} />
          ) : (
            <>
              <Image accessible={false} source={props.brandImage} style={styles.brandMark} />
              <Text numberOfLines={1} style={[styles.brandName, { color: colors.foreground }]}>
                Lynxus Pro
              </Text>
            </>
          )}
          <View style={styles.headerAction}>{props.headerAction}</View>
        </View>
        <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
          {props.tabs.map((tab) => {
            const selected = props.selectedTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => props.onSelect(tab.id)}
                style={[
                  styles.tab,
                  { borderBottomColor: selected ? colors.accent : "transparent" },
                ]}
              >
                {tab.icon}
                <Text
                  numberOfLines={1}
                  style={[styles.tabLabel, { color: selected ? colors.accent : colors.foreground }]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.list}>{props.children}</View>
      <View
        style={[
          styles.footer,
          { borderTopColor: colors.border, paddingBottom: Math.max(props.bottomInset, 12) },
        ]}
      >
        {props.footer.slice(0, 1).map(footerAction)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.newThreadLabel}
          disabled={props.disabled}
          onPress={props.onNewThread}
          style={[
            styles.newThread,
            { backgroundColor: colors.accent, opacity: props.disabled ? 0.5 : 1 },
          ]}
        >
          {props.newThreadIcon}
        </Pressable>
        {props.footer.slice(1).map(footerAction)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minWidth: 0 },
  header: { paddingHorizontal: 16, paddingTop: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36, marginBottom: 8 },
  brandMark: { width: 32, height: 32, borderRadius: 7 },
  brandName: { flexShrink: 1, fontSize: 20, lineHeight: 28, fontWeight: "600" },
  headerAction: { marginLeft: "auto" },
  newThread: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: { fontSize: 14, lineHeight: 22, flexShrink: 1 },
  tabs: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth },
  tab: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderBottomWidth: 2,
    paddingHorizontal: 4,
  },
  tabLabel: { fontSize: 13, lineHeight: 20 },
  list: { flex: 1, minHeight: 0 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerAction: {
    minHeight: 48,
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
