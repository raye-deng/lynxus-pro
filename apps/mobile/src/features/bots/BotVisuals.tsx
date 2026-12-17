import type { ReactNode } from "react";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { DotMascotAvatar } from "./DotMascotAvatar";

type Palette = {
  readonly foreground: string;
  readonly muted: string;
  readonly surface: string;
  readonly selected: string;
};

export function MobileBotAvatar({
  url,
  size,
  palette,
  fallback,
}: {
  readonly url?: string | undefined;
  readonly size: number;
  readonly palette: Palette;
  readonly fallback: ReactNode;
}) {
  const [failed, setFailed] = useState<string>();
  return (
    <View style={[styles.avatar, { width: size, height: size, backgroundColor: palette.surface }]}>
      {url && failed !== url ? (
        <Image
          accessibilityIgnoresInvertColors
          source={{ uri: url }}
          style={{ width: size, height: size }}
          onError={() => setFailed(url)}
        />
      ) : (
        fallback
      )}
    </View>
  );
}

export function MobilePinnedBotRow({
  selected,
  environmentLabel,
  environmentIcon,
  onPress,
  url,
  palette,
  fallback,
  unread,
  unreadLabel,
  disabled = false,
}: {
  readonly selected: boolean;
  readonly environmentLabel?: string | undefined;
  readonly environmentIcon?: ReactNode;
  readonly onPress: () => void;
  readonly url?: string | undefined;
  readonly palette: Palette;
  readonly fallback: ReactNode;
  readonly unread: boolean;
  readonly unreadLabel: string;
  readonly disabled?: boolean;
}) {
  return (
    <Pressable
      testID="pinned-dot-session"
      accessibilityRole="button"
      accessibilityLabel={["小D", environmentLabel, unread ? unreadLabel : null]
        .filter(Boolean)
        .join(" · ")}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: selected || pressed ? palette.selected : "transparent" },
      ]}
    >
      <DotMascotAvatar
        fallback={<MobileBotAvatar size={28} url={url} palette={palette} fallback={fallback} />}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={[styles.label, { color: palette.foreground }]}>
          小D
        </Text>
        {environmentLabel ? (
          <View style={styles.environmentRow}>
            {environmentIcon}
            <Text numberOfLines={1} style={[styles.environment, { color: palette.muted }]}>
              {environmentLabel}
            </Text>
          </View>
        ) : null}
      </View>
      {unread ? (
        <View
          testID="bot-unread-indicator"
          className="size-2 rounded-full bg-emerald-600 dark:bg-emerald-400"
        />
      ) : null}
    </Pressable>
  );
}

export function MobileBotAuthor({
  url,
  palette,
  fallback,
}: {
  readonly url?: string | undefined;
  readonly palette: Palette;
  readonly fallback: ReactNode;
}) {
  return (
    <View style={styles.author}>
      <MobileBotAvatar url={url} size={22} palette={palette} fallback={fallback} />
      <Text style={[styles.name, { color: palette.muted }]}>小D</Text>
    </View>
  );
}

export function MobileBotImage({ uri, name }: { readonly uri: string; readonly name: string }) {
  const [aspect, setAspect] = useState(1);
  return (
    <Image
      accessibilityRole="image"
      accessibilityLabel={name}
      source={{ uri }}
      resizeMode="contain"
      style={[styles.image, { aspectRatio: aspect }]}
      onLoad={({ nativeEvent }) => {
        const { width, height } = nativeEvent.source ?? { width: 0, height: 0 };
        if (width > 0 && height > 0) setAspect(Math.min(2.8, Math.max(0.65, width / height)));
      }}
    />
  );
}
const styles = StyleSheet.create({
  avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    marginHorizontal: 8,
    paddingHorizontal: 9,
    borderRadius: 8,
    gap: 9,
  },
  label: { fontSize: 14, fontWeight: "600" },
  environmentRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  environment: { flexShrink: 1, fontSize: 11 },
  author: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 5 },
  name: { fontSize: 12, fontWeight: "500" },
  image: {
    width: 124,
    maxWidth: "100%",
    height: undefined,
    maxHeight: 96,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
});
