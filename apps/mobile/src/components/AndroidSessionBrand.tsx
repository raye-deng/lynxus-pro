import { useLocale } from "gt-react-native";
import { Image, StyleSheet, Text, View } from "react-native";
import { launchWordmark } from "../features/brand/launch-wordmark";

const mark = require("../../assets/android-launch-brand-original.png");

/** Crop the transparent Android safe-area canvas, not the original artwork. */
export function AndroidSessionMark({ size }: { readonly size: number }) {
  return (
    <View accessible={false} style={[styles.mark, { width: size, height: size }]}>
      <Image accessible={false} source={mark} resizeMode="contain"
        style={{ width: size * 2.18, height: size * 2.18 }} />
    </View>
  );
}

export function AndroidSessionBrand(props: {
  readonly color: string;
  readonly size?: number;
}) {
  const locale = useLocale();
  const size = props.size ?? 24;
  return (
    <View style={styles.brand} accessible={false}>
      <AndroidSessionMark size={size + 1} />
      <View style={styles.wordmark}>
        <Text allowFontScaling={false} numberOfLines={1}
          style={[styles.name, { color: props.color, fontSize: size }]}>
          {launchWordmark(locale)}
        </Text>
        <Text allowFontScaling={false}
          style={[styles.pro, { color: props.color, fontSize: size / 2 }]}>Pro</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  brand: { minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  wordmark: { flexDirection: "row", alignItems: "baseline", gap: 4, flexShrink: 1 },
  name: { fontWeight: "800", letterSpacing: -0.5, includeFontPadding: false, flexShrink: 1 },
  pro: { fontWeight: "700", opacity: 0.86, includeFontPadding: false },
});
