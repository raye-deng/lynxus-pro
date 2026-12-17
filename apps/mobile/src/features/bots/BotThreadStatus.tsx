import { T, useGT } from "gt-react-native";
import { Pressable, View } from "react-native";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";

export function BotThreadStatus({
  status,
  onRetry,
}: {
  status: "loading" | "unavailable" | "unconfigured";
  onRetry: () => void;
}) {
  const gt = useGT();
  return (
    <View
      testID="bot-thread-status"
      accessibilityLiveRegion="polite"
      style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 16 }}
    >
      {status === "loading" ? (
        <>
          <AppActivityIndicator accessibilityLabel={gt("Connecting…")} />
          <Text className="text-center text-sm text-muted-foreground">
            <T>Connecting…</T>
          </Text>
        </>
      ) : status === "unavailable" ? (
        <>
          <Text className="text-center text-sm text-muted-foreground">
            <T>The connection is unavailable. Your draft is kept.</T>
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            className="min-h-11 justify-center rounded-lg border border-border px-4"
          >
            <Text className="font-t3-medium text-foreground">
              <T>Retry</T>
            </Text>
          </Pressable>
        </>
      ) : (
        <Text className="text-center text-sm text-muted-foreground">
          <T>Authorize this Bot connection on the paired Desktop.</T>
        </Text>
      )}
    </View>
  );
}
