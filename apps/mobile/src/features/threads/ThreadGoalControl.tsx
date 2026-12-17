import { useAtomValue } from "@effect/atom-react";
import type { OrchestrationV2ProviderGoal, ScopedThreadRef } from "@lynxus-pro/contracts";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, ScrollView, View, type ViewInstance } from "react-native";

import { AppText } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { flattenThemeColor, themeAccentWithContrast } from "../../lib/mobileTheme";
import { environmentThreadDetails } from "../../state/threads";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { useComposerPopoverHost } from "./ComposerPopoverHost";
import type { FloatingWorkingStatus } from "./floating-working-status";

type GoalState = OrchestrationV2ProviderGoal["status"];
type GoalFrame = { readonly x: number; readonly y: number; readonly width: number };
const GOAL_ICON_TONES = {
  light: { paused: "#875613", blocked: "#B43154", usage_limited: "#A05B14", budget_limited: "#934B1A", complete: "#1D795F" },
  dark: { paused: "#F4C470", blocked: "#FFA1BA", usage_limited: "#FFC180", budget_limited: "#FFB797", complete: "#80DAB6" },
} as const;

export function ThreadGoalControl(props: {
  readonly status: Extract<FloatingWorkingStatus, { kind: "goal" }>;
  readonly goalState: GoalState;
  readonly objective: string;
  readonly expanded: boolean;
  readonly onExpand: () => void;
  readonly onClose: () => void;
  readonly usage: string | null;
  readonly maxDetailsHeight: number;
  readonly topInset: number;
  readonly detailRef: ScopedThreadRef;
}) {
  const { expanded, onClose, status, objective, usage, detailRef, topInset, maxDetailsHeight } = props;
  const focused = useIsFocused();
  const host = useComposerPopoverHost();
  const hostRef = host?.hostRef;
  const setGoalContent = host?.setGoalContent;
  const anchorRef = useRef<ViewInstance>(null);
  const [frame, setFrame] = useState<GoalFrame | null>(null);
  const { themeVariables, themeAppearance } = useAppearancePreferences();
  const surface = flattenThemeColor(themeVariables["--color-card-alt"], themeVariables["--color-screen"]);
  const tone = props.goalState === "active"
    ? themeVariables["--color-primary"]
    : GOAL_ICON_TONES[themeAppearance][props.goalState];
  const iconColor = themeAccentWithContrast(tone, [surface], 3.15);

  useFocusEffect(
    useCallback(() => {
      if (!expanded) return;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        onClose();
        return true;
      });
      return () => subscription.remove();
    }, [expanded, onClose]),
  );

  const measureAnchor = useCallback(() => {
    const hostView = hostRef?.current;
    if (!focused || !expanded || !hostView) return;
    anchorRef.current?.measureLayout(hostView, (x, y, width) => {
      if (width <= 0) return;
      setFrame((current) =>
        current?.x === x && current.y === y && current.width === width ? current : { x, y, width },
      );
    });
  }, [expanded, focused, hostRef]);

  // Composer resizing can move the anchor without changing the pill's own dimensions.
  useEffect(() => {
    measureAnchor();
  });

  const availableHeight = frame === null ? 0 : Math.min(maxDetailsHeight, frame.y - topInset - 14);
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- render the measured panel in the sticky host instead of resizing the composer/list
  useEffect(() => {
    if (!setGoalContent || !focused || !expanded || frame === null || availableHeight < 44) return;
    setGoalContent(
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          left: frame.x,
          top: frame.y - 6 - availableHeight,
          width: frame.width,
          height: availableHeight,
          paddingHorizontal: 16,
          alignItems: "center",
          justifyContent: "flex-end",
        }}
      >
        <View className="w-full overflow-hidden rounded-2xl border border-border bg-card-alt"
          style={{ maxWidth: 420, maxHeight: availableHeight, elevation: 10 }}
        >
          <ScrollView
            testID="android-thread-goal-overlay"
            style={{ maxHeight: availableHeight }}
            contentContainerStyle={{ padding: 14, gap: 10 }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            <AppText accessibilityRole="header" className="font-t3-medium text-xs text-foreground-muted">
              {status.label}
            </AppText>
            <AppText selectable className="text-sm leading-[21px] text-foreground">
              {objective}
            </AppText>
            {usage ? <AppText className="text-xs text-foreground-muted">{usage}</AppText> : null}
            <GoalPlan detailRef={detailRef} />
            {status.actions.length > 0 ? (
              <View style={{ flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8 }}>
                {status.actions.map((action) => (
                  <Pressable
                    key={action.label}
                    accessibilityRole="button"
                    accessibilityLabel={action.accessibilityLabel}
                    accessibilityState={{ disabled: action.disabled }}
                    disabled={action.disabled}
                    onPress={action.onPress}
                    className="rounded-xl bg-secondary"
                    style={{
                      minHeight: 44,
                      minWidth: 48,
                      paddingHorizontal: 12,
                      justifyContent: "center",
                      opacity: action.disabled ? 0.5 : 1,
                    }}
                  >
                    <AppText className="font-t3-medium text-[13px] text-foreground">{action.label}</AppText>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>,
    );
    return () => setGoalContent(null);
  }, [availableHeight, detailRef, expanded, focused, frame, objective, setGoalContent, status, usage]);

  if (!focused) return null;
  return (
    <View
      ref={anchorRef}
      collapsable={false}
      onLayout={measureAnchor}
      pointerEvents="box-none"
      className="w-full flex-row justify-center px-4"
    >
      <Pressable
        testID="android-thread-goal-toggle"
        accessibilityRole="button"
        accessibilityLabel={status.accessibilityLabel}
        accessibilityState={{ expanded }}
        onPress={expanded ? onClose : props.onExpand}
        className="max-w-full justify-center"
        style={{ minHeight: 42 }}
      >
        <View
          pointerEvents="none"
          className="flex-row items-center gap-1.5 rounded-full border border-border bg-card-alt px-2.5"
          style={{ minHeight: 30 }}
        >
          <SymbolView name="target" size={15} tintColor={iconColor} />
          <AppText className="shrink font-t3-medium text-xs text-foreground" numberOfLines={1}>
            {status.label}
          </AppText>
          <SymbolView
            name={expanded ? "chevron.up" : "chevron.down"}
            size={12}
            tintColorClassName="accent-foreground-muted"
          />
        </View>
      </Pressable>
    </View>
  );
}

function GoalPlan(props: { readonly detailRef: ScopedThreadRef }) {
  const gt = useGT();
  const thread = useAtomValue(environmentThreadDetails.quietThreadAtom(props.detailRef));
  const plan = thread?.projection.plans.findLast((entry) => entry.status !== "superseded");
  if (!plan) return null;
  return (
    <View style={{ gap: 8 }}>
      <AppText className="text-xs text-foreground-muted">{gt("Plan")}</AppText>
      {plan.kind === "proposed_plan" ? (
        <AppText selectable className="text-[13px] leading-5 text-foreground">
          {plan.markdown}
        </AppText>
      ) : (
        plan.steps.map((step) => (
          <View key={step.id} style={{ flexDirection: "row", gap: 8 }}>
            <SymbolView
              name={
                step.status === "completed"
                  ? "checkmark.circle.fill"
                  : step.status === "running"
                    ? "circle.inset.filled"
                    : "circle"
              }
              size={16}
              tintColorClassName={
                step.status === "running" ? "accent-foreground" : "accent-foreground-muted"
              }
            />
            <AppText
              className={`flex-1 text-[13px] leading-5 ${step.status === "completed" ? "text-foreground-muted" : "text-foreground"}`}
            >
              {step.text}
            </AppText>
          </View>
        ))
      )}
    </View>
  );
}
