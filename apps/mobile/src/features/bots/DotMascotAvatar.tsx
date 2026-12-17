import { dotAvatarMotion, dotAvatarStill } from "@lynxus-pro/shared/dotAvatarArtwork";
import { useIsFocused } from "@react-navigation/native";
import { Image as AnimatedImage } from "expo-image";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, AppState, Image, StyleSheet, View } from "react-native";

export function FocusedDotMascotAvatar({
  fallback,
  size = 28,
}: {
  readonly fallback: ReactNode;
  readonly size?: 28 | 36;
}) {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    const state = AppState.addEventListener("change", (value) => setActive(value === "active"));
    let watching = true;
    let receivedUpdate = false;
    const settings = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      receivedUpdate = true;
      setReduce(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(
      (value) => {
        if (watching && !receivedUpdate) setReduce(value);
      },
      () => {},
    );
    return () => {
      watching = false;
      state.remove();
      settings.remove();
    };
  }, []);
  return <DotMascotAvatar size={size} motion={focused && active && !reduce} fallback={fallback} />;
}

const still = { uri: dotAvatarStill };
const animated = { uri: dotAvatarMotion };

export function DotMascotAvatar({
  fallback,
  motion = false,
  size = 28,
}: {
  readonly fallback: ReactNode;
  readonly motion?: boolean;
  readonly size?: 28 | 36;
}) {
  const [failed, setFailed] = useState<"motion" | "still">();
  if (failed === "still") return fallback;
  return (
    <View testID="dot-mascot" style={[styles.slot, { width: size, height: size }]}>
      {motion && failed !== "motion" ? (
        <AnimatedImage
          accessible={false}
          accessibilityIgnoresInvertColors
          source={animated}
          style={{ width: size, height: size }}
          autoplay
          contentFit="contain"
          useAppleWebpCodec={false}
          onError={() => setFailed("motion")}
        />
      ) : (
        <Image
          accessible={false}
          accessibilityIgnoresInvertColors
          source={still}
          style={{ width: size, height: size }}
          resizeMode="contain"
          onError={() => setFailed("still")}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { borderRadius: 8, overflow: "hidden" },
});
