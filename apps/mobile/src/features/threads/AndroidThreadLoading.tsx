import { useGT } from "gt-react-native";
import { createContext, use, useCallback, useLayoutEffect, useState, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { BrandMark } from "../../components/BrandMark";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText } from "../../components/ui/AppText";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";

const ReportLoading = createContext<(() => () => void) | null>(null);

/** Keep one visible spinner mounted while the route shell hands off to the message list. */
export function AndroidThreadLoadingHost({ children }: { readonly children: ReactNode }) {
  const [active, setActive] = useState(0);
  const register = useCallback(() => {
    setActive((count) => count + 1);
    return () => setActive((count) => count - 1);
  }, []);
  return (
    <ReportLoading value={register}>
      <View style={styles.host}>
        {children}
        {active > 0 ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlay]}>
            <LoadingContents />
          </View>
        ) : null}
      </View>
    </ReportLoading>
  );
}

function LoadingContents() {
  const gt = useGT();
  const { themeVariables } = useAppearancePreferences();
  const title = gt("Loading messages…");
  return (
    <View
      testID="android-thread-detail-loading"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={title}
      accessibilityState={{ busy: true }}
      style={styles.content}
    >
      <BrandMark compact />
      <AppText className="text-center text-sm text-foreground-muted">{title}</AppText>
      <AppActivityIndicator size="small" color={themeVariables["--color-primary"]} />
    </View>
  );
}

export function AndroidThreadLoading() {
  const register = use(ReportLoading);
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- Register and unregister in the same layout commit so route-to-feed handoff retains the hosted animation.
  useLayoutEffect(() => register?.(), [register]);
  if (register) return null;
  // Inspector and embedded layouts keep the indicator local to their own pane.
  return (
    <View pointerEvents="none" style={styles.inline}>
      <LoadingContents />
    </View>
  );
}

/** Only data loading can cover the conversation; scroll readiness is not data readiness. */
export function AndroidHistoryLoading(props: {
  readonly history: "ready" | "loading" | "unavailable";
  readonly hasRows: boolean;
  readonly hasWorktreeSetup: boolean;
  readonly top: number;
  readonly left: number;
  readonly right: number;
}) {
  if (
    Platform.OS !== "android" ||
    props.history !== "loading" ||
    props.hasRows ||
    props.hasWorktreeSetup
  )
    return null;
  return (
    <View
      pointerEvents="none"
      className="bg-thread-canvas"
      style={[StyleSheet.absoluteFill, { top: props.top, left: props.left, right: props.right }]}
    >
      <AndroidThreadLoading />
    </View>
  );
}

const styles = StyleSheet.create({
  host: { flex: 1 },
  overlay: { alignItems: "center", justifyContent: "center", paddingBottom: 72 },
  inline: { flex: 1, justifyContent: "center", alignItems: "center" },
  content: { alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20 },
});
