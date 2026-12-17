import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { EnvironmentId } from "@lynxus-pro/contracts";
import { providerClients } from "@lynxus-pro/client-runtime/provider-clients";
import {
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  subscriptionLimitCards,
  subscriptionLimitReading,
  paceRemainingPercent,
  remainingPercent,
  type LimitAccount,
  type LimitPoolWindow,
} from "@lynxus-pro/shared/usageLimits";
import {
  collectExternalUsageLinks,
  collectLimitNotices,
  cursorUsageWindowDetails,
} from "@lynxus-pro/shared/usageLimitsCopy";
import { msg, T, useGT, useMessages, Var } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useNowMinuteMs } from "../../lib/clock";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ProviderIcon } from "../../components/ProviderIcon";
import type { MessageResolver } from "../../i18n/messages";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { environmentPresentations } from "../../state/presentation";
import { ResetCredits, resetLabels } from "./UsageLimitsSection";

function emailInitials(email: string) {
  const [local = "", domain = ""] = email.split("@");
  return `${local[0] ?? ""}${domain[0] ?? ""}`.toUpperCase();
}

function accountName(account: LimitAccount, resolve: MessageResolver) {
  if (account.displayName) {
    return account.email
      ? account.displayName.split(account.email).join(emailInitials(account.email))
      : account.displayName;
  }
  if (!account.email) return providerClients.get(account.driver)?.label ?? account.driver;
  return emailInitials(account.email) || resolve(msg("Account", { $context: "fallback account name" }));
}

function LimitReading(props: {
  readonly window: LimitAccount["limits"]["windows"][number];
  readonly now: number;
  readonly label: string | null;
  readonly description?: string;
  readonly details?: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const { remaining, state } = subscriptionLimitReading(props.window);
  const expires = props.window.resetsAt ? Date.parse(props.window.resetsAt) : NaN;
  const reset = expires <= props.now ? gt("Awaiting refreshed limits")
    : resetLabels(props.window, props.now, m)?.full;
  const status = state === "unknown" ? gt("Usage unavailable")
    : state === "depleted" ? gt("Limit reached")
    : state === "low" ? gt("Low remaining quota") : gt("Available");
  const palette = state === "depleted" ? ["bg-red-100 dark:bg-red-950", "bg-red-600 dark:bg-red-400", "text-danger-foreground"]
    : state === "low" ? ["bg-amber-100 dark:bg-amber-950", "bg-amber-700 dark:bg-amber-400", "text-warning-foreground"]
    : ["bg-primary/15", "bg-primary", "text-foreground-muted"];
  return (
    <View className="gap-1.5">
      <View className="min-w-0 flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <Text className="min-w-0 shrink text-sm font-t3-medium text-foreground">
          {props.label ?? props.window.label}
        </Text>
        <Text className="ms-auto shrink-0 text-xs tabular-nums text-foreground-muted">
          {remaining === null ? "—" : (
            <T><Text className="text-xl font-t3-bold text-foreground"><Var>{remaining}</Var>%</Text>{" "}left</T>
          )}
        </Text>
      </View>
      {props.description ? <Text className="text-xs text-foreground-muted">{props.description}</Text> : null}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className={`h-1.5 w-full overflow-hidden rounded-full ${remaining === null ? "bg-subtle" : palette[0]}`}
      >
        {remaining === null ? null : <View className={`h-full rounded-full ${palette[1]}`} style={{ width: `${remaining}%` }} />}
      </View>
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <Text className="shrink text-xs text-foreground-muted">{reset ?? gt("Reset time unknown")}</Text>
        <View className="flex-row items-center gap-1">
          <Text className={`text-xs ${palette[2]}`}>{status}</Text>
          {props.details ? <SymbolView name="chevron.right" size={10} tintColorClassName="accent-foreground-muted" /> : null}
        </View>
      </View>
    </View>
  );
}

export function UsageLimitsSection({
  now,
  failedLabels,
  selectedEnvironmentIds,
}: {
  readonly now: number;
  readonly failedLabels: readonly string[];
  readonly selectedEnvironmentIds: ReadonlySet<EnvironmentId> | null;
  readonly wide?: boolean;
}) {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const selected =
    selectedEnvironmentIds === null
      ? presentations
      : new Map([...presentations].filter(([id]) => selectedEnvironmentIds.has(id)));
  const pools = collectLimitPools(collectLimitAccounts(selected), now);
  const quotaSources = collectHttpQuotaSources(selected);
  const m = useMessages();
  const notices = collectLimitNotices(selected, m);
  const externalLinks = collectExternalUsageLinks(selected, m);
  const navigation = useNavigation();
  const gt = useGT();
  return (
    <View className="gap-6">
      {pools.length === 0 &&
      notices.length === 0 &&
      failedLabels.length === 0 &&
      externalLinks.length === 0 &&
      quotaSources.length === 0 ? (
        <Text className="py-12 text-center text-base text-foreground-muted">
          {selected.size === 0
            ? gt("Select an environment to see limits.")
            : gt("No provider on the selected environments reports subscription limits.")}
        </Text>
      ) : null}
      {quotaSources.map((source) => (
        <View key={source.key} className="gap-3 rounded-[24px] bg-grouped-card p-4">
          <Text className="text-base font-t3-medium text-foreground">{source.label}</Text>
          {source.quotaAccounts?.map((account) => (
            <View key={account.id} className="gap-1">
              <Text className="text-sm font-t3-medium text-foreground">{account.label}</Text>
              {account.windows.map((window) => (
                <View key={`${window.kind}:${window.id}`} className="border-t border-border-subtle py-2">
                  <LimitReading window={window} now={now} label={window.label} />
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
      {pools.map((pool) => {
        const cards = subscriptionLimitCards(pool);
        if (cards.length === 0) return null;
        return (
          <View key={pool.driver} className="gap-3">
            <View className="flex-row items-center gap-2 px-1">
              <ProviderIcon provider={pool.driver} size={18} />
              <Text className="text-base font-t3-medium text-foreground">
                {providerClients.get(pool.driver)?.label ?? pool.driver}
              </Text>
            </View>
            {cards.map(({ account, rows }) => (
              <View key={account.key} className="min-w-0 rounded-xl border border-border-subtle bg-grouped-card px-3 py-2">
                <View className="min-w-0 flex-row flex-wrap items-center gap-2 pb-2">
                  <ProviderIcon provider={pool.driver} size={20} />
                  <View className="min-w-0 flex-1">
                    <Text className="text-sm font-t3-bold text-foreground">{accountName(account, m)}</Text>
                    {account.plan ? <Text className="text-xs text-foreground-muted">{account.plan}</Text> : null}
                  </View>
                  {account.sourceLabel ? (
                    <Text className="shrink rounded-full bg-subtle px-2 py-0.5 text-xs text-foreground-muted">{account.sourceLabel}</Text>
                  ) : null}
                </View>
                {rows.map(({ key, poolWindowId, member }) => {
                  const details = pool.driver === "cursor" ? cursorUsageWindowDetails(poolWindowId, pool, m) : undefined;
                  return (
                    <Pressable key={key} accessibilityRole="button" accessibilityHint={gt("Show account details")}
                      className="min-h-11 border-t border-border-subtle py-2 active:opacity-70"
                      onPress={() => navigation.navigate("SettingsUsageAccount", {
                        accountKey: account.key,
                        windowId: poolWindowId,
                        windowKind: member.window.kind,
                        environmentIds: selectedEnvironmentIds === null ? null : [...selectedEnvironmentIds],
                      })}
                    >
                      <LimitReading window={member.window} now={now} label={details ? details.label : member.window.label}
                        {...(details?.description ? { description: details.description } : {})} details />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        );
      })}
      {externalLinks.map((link) => (
        <View key={link.url} className="gap-3 rounded-xl border border-border-subtle p-4">
          <Text className="text-base font-t3-medium text-foreground">{link.label}</Text>
          <Text className="text-xs text-foreground-muted">{link.accounts.join(", ")}</Text>
          {link.message ? (
            <Text className="text-sm text-foreground-muted">{link.message}</Text>
          ) : null}
          <Pressable
            accessibilityRole="link"
            className="min-h-11 justify-center"
            onPress={() => void tryOpenExternalUrl(link.url)}
          >
            <Text className="text-sm font-t3-medium text-primary">
              <T>Manage usage</T>
            </Text>
          </Pressable>
        </View>
      ))}
      {notices.length > 0 || failedLabels.length > 0 ? (
        <View
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          className="flex-row items-start gap-2 rounded-xl border border-warning-border bg-warning px-3.5 py-3"
        >
          <SymbolView
            name="exclamationmark.triangle"
            size={16}
            tintColorClassName="accent-warning-foreground"
          />
          <View className="min-w-0 flex-1 gap-0.5">
            {notices.map((notice) => (
              <Text key={notice} className="text-sm font-t3-medium text-warning-foreground">
                {notice}
              </Text>
            ))}
            {failedLabels.length > 0 ? (
              <Text className="text-sm font-t3-medium text-warning-foreground">
                <T>
                  <Var>{failedLabels.join(", ")}</Var> could not refresh limits. Showing the last
                  known values.
                </T>
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

type AccountScreenProps = StaticScreenProps<{
  accountKey: string;
  windowId: string;
  windowKind: LimitPoolWindow["kind"];
  environmentIds: readonly string[] | null;
}>;

export function UsageLimitAccountScreen({ route }: AccountScreenProps) {
  const insets = useSafeAreaInsets();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const { accountKey, windowId, windowKind, environmentIds } = route.params;
  const now = useNowMinuteMs();
  const selectedIds =
    environmentIds === null ? null : new Set(environmentIds.map((id) => EnvironmentId.make(id)));
  const selected =
    selectedIds === null
      ? presentations
      : new Map([...presentations].filter(([id]) => selectedIds.has(id)));
  const accounts = collectLimitAccounts(selected);
  const account = accounts.find((candidate) => candidate.key === accountKey);
  const pool = collectLimitPools(accounts, now)
    .find((candidate) => candidate.driver === account?.driver)
    ?.windows.find((candidate) => candidate.id === windowId && candidate.kind === windowKind);
  const window = pool?.members.find((member) => member.account.key === accountKey)?.window;
  const evenPace = window ? paceRemainingPercent(window, now) : null;
  const reset = pool?.resets.find((candidate) => candidate.member.account.key === accountKey);
  const [revealed, setRevealed] = useState(false);
  const gt = useGT();
  return (
    <SettingsScreen title={gt("Account", { $context: "screen title" })}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-5 p-5"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        {!account || !window ? (
          <Text className="text-base text-foreground-muted">
            <T>This account is no longer reporting limits on the selected environments.</T>
          </Text>
        ) : (
          <>
            <View className="gap-2">
              <View className="flex-row items-center gap-2">
                <ProviderIcon provider={account.driver} size={24} />
                <Text className="flex-1 text-xl font-t3-bold text-foreground">
                  {account.displayName ??
                    providerClients.get(account.driver)?.label ??
                    account.driver}
                </Text>
              </View>
              {account.email ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    revealed ? gt("Hide account email") : gt("Reveal account email")
                  }
                  onPress={() => setRevealed((value) => !value)}
                  className="min-h-[44px] justify-center"
                >
                  <Text className="text-sm text-foreground-muted">
                    {revealed ? account.email : "••••••@••••••"}
                  </Text>
                </Pressable>
              ) : null}
              {account.plan ? (
                <Text selectable className="text-sm text-foreground-muted">
                  {account.plan}
                </Text>
              ) : null}
            </View>
            <View className="gap-3 rounded-[24px] border-continuous bg-grouped-card p-4">
              <Text className="text-sm font-t3-medium text-foreground">{window.label}</Text>
              <Text className="text-3xl font-t3-bold tabular-nums text-foreground">
                <T>
                  <Var>{remainingPercent(window)}</Var>% left
                </T>
              </Text>
              {window.resetsAt ? (
                <Text selectable className="text-sm text-foreground-muted">
                  <T>
                    Resets{" "}
                    <Var>
                      {new Date(window.resetsAt).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </Var>
                  </T>
                </Text>
              ) : null}
              {evenPace !== null ? (
                <Text className="text-sm text-foreground-muted">
                  <T>
                    Even pace: <Var>{evenPace}</Var>% left by now
                  </T>
                </Text>
              ) : null}
              {reset && reset.restoresPercent > 0 ? (
                <Text className="text-sm text-foreground-muted">
                  <T>
                    Restores <Var>{reset.restoresPercent}</Var>% of the pool
                  </T>
                </Text>
              ) : null}
            </View>
            <View className="gap-2 rounded-[24px] border-continuous bg-grouped-card p-4">
              <Text className="text-sm font-t3-medium text-foreground">
                {account.environments.length
                  ? gt("Signed in", {
                      $context: "heading for environments signed in to the account",
                    })
                  : gt("Source", { $context: "heading for where account limits come from" })}
              </Text>
              {account.environments.length ? (
                account.environments.map((environment) => (
                  <Text key={environment.environmentId} className="text-sm text-foreground-muted">
                    {environment.label}
                  </Text>
                ))
              ) : (
                <Text className="text-sm text-foreground-muted">{account.sourceLabel}</Text>
              )}
            </View>
            {account.redeem && account.limits.resetCredits ? (
              <View className="gap-3 rounded-[24px] border-continuous bg-grouped-card p-4">
                <Text className="text-sm font-t3-medium text-foreground">
                  <T>Reset credits</T>
                </Text>
                <ResetCredits
                  key={account.key}
                  environmentId={account.redeem.environmentId}
                  input={account.redeem.input}
                  credits={account.limits.resetCredits}
                  now={now}
                />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SettingsScreen>
  );
}
