import { EnvironmentMachineSymbol } from "../../components/EnvironmentMachineSymbol";
import { useServerConfigs } from "../../state/entities";
import { resolveEnvironmentMachineKind } from "@lynxus-pro/contracts";
import { useNavigationState } from "@react-navigation/native";
import { View } from "react-native";
import { useGT } from "gt-react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import { useWorkspaceEnvironments } from "../../state/workspace";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { useBotPresence } from "./botPresence";
import { MobilePinnedBotRow } from "./BotVisuals";

export function PinnedMobileBot({ enabled = true }: { readonly enabled?: boolean }) {
  const environments = useWorkspaceEnvironments();
  const serverConfigs = useServerConfigs();
  const choose = useSelectWorkspaceDetail();
  const selectedEnvironmentId = useNavigationState((state) => {
    const active = state.routes[state.index];
    return active?.name === "Bots"
      ? (active.params as ReactNavigation.RootParamList["Bots"] | undefined)?.environmentId
      : undefined;
  });
  const presence = useBotPresence();
  const gt = useGT();
  const colors = useUniwindTheme();
  const available = environments.filter(
    ({ isEnabled, environmentId }) => isEnabled && presence.has(environmentId),
  );
  if (!enabled || !available.length) return null;
  return (
    <View accessibilityRole="summary">
      <Text
        accessibilityRole="header"
        className="px-4 pb-1 pt-2 font-t3-bold text-xs text-drawer-foreground-muted"
      >
        {gt("Bots")}
      </Text>
      {available.map(({ environmentId, environmentLabel, connectionState }) => (
        <MobilePinnedBotRow
          key={environmentId}
          selected={selectedEnvironmentId === environmentId}
          onPress={() => choose({ name: "Bots", params: { environmentId } })}
          disabled={connectionState !== "connected"}
          environmentLabel={environmentLabel ?? String(environmentId)}
          unread={
            selectedEnvironmentId !== environmentId &&
            presence.get(environmentId)!.latest > presence.get(environmentId)!.seen
          }
          environmentIcon={
            <EnvironmentMachineSymbol
              kind={resolveEnvironmentMachineKind(serverConfigs.get(environmentId) ?? null)}
              size={11}
              tintColorClassName="accent-foreground-tertiary"
            />
          }
          fallback={
            <SymbolView name="robot" size={15} tintColor={colors["--color-drawer-foreground"]} />
          }
          unreadLabel={gt("Unread messages")}
          palette={{
            foreground: colors["--color-drawer-foreground"],
            muted: colors["--color-foreground-muted"],
            surface: colors["--color-subtle"],
            selected: colors["--color-thread-selected"],
          }}
        />
      ))}
    </View>
  );
}
