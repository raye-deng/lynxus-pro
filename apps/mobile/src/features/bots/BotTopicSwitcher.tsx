import type { SlackDotResult, SlackDotThread } from "@lynxus-pro/contracts";
import { T, useGT } from "gt-react-native";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ViewInstance,
  useWindowDimensions,
} from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { useUniwindTheme } from "../../lib/useUniwindTheme";

type Topic = SlackDotThread & { readonly unread?: boolean };
type Anchor = { readonly center: number; readonly bottom: number };

function utf8Size(value: string) {
  let size = 0;
  for (const char of value) {
    const cp = char.codePointAt(0) ?? 0;
    size += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return size;
}

export function BotTopicSwitcher({
  current,
  threads,
  onChoose,
  onDiscover,
  onCreate,
  onPreview,
  onImport,
}: {
  readonly current: string | null;
  readonly threads: ReadonlyArray<Topic>;
  readonly onChoose: (id: string) => void;
  readonly onDiscover?: ((cursor?: string) => Promise<SlackDotResult>) | undefined;
  readonly onCreate?: ((title: string, text: string) => Promise<SlackDotResult>) | undefined;
  readonly onPreview: (link: string) => Promise<SlackDotResult>;
  readonly onImport: (link: string) => Promise<SlackDotResult>;
}) {
  const gt = useGT();
  const palette = useUniwindTheme();
  const dims = useWindowDimensions();
  const trigger = useRef<ViewInstance>(null);
  const epoch = useRef(0);
  const inFlight = useRef(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [candidates, setCandidates] = useState<NonNullable<SlackDotResult["importCandidates"]>>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [topicTitle, setTopicTitle] = useState("");
  const [firstMessage, setFirstMessage] = useState("");
  const [creationUncertain, setCreationUncertain] = useState(false);
  const [link, setLink] = useState("");
  const [preview, setPreview] = useState<SlackDotResult | null>(null);
  const [failure, setFailure] = useState(false);
  const [busy, setBusy] = useState(false);
  const canAct = !busy && Boolean(link.trim());
  const titleValue = topicTitle.trim();
  const firstValue = firstMessage.trim();
  const tooLong =
    Array.from(titleValue).length > 80 || utf8Size(titleValue) > 320 || utf8Size(firstValue) > 4000;
  const canCreate = !busy && !creationUncertain && Boolean(titleValue && firstValue) && !tooLong;

  function close() {
    if (creating && inFlight.current) return;
    epoch.current++;
    inFlight.current = false;
    setAnchor(null);
    setImporting(false);
    setCreating(false);
    setBusy(false);
  }

  function open() {
    const revision = ++epoch.current;
    trigger.current?.measureInWindow((x, y, width, height) => {
      if (epoch.current === revision) setAnchor({ center: x + width / 2, bottom: y + height });
    });
  }

  async function discover(cursor?: string) {
    if (!onDiscover || inFlight.current) return;
    const revision = epoch.current;
    setFailure(false);
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await onDiscover(cursor);
      if (revision !== epoch.current) return;
      if (result.status === "ready") {
        setCandidates((previous) => {
          const unique = new Map(
            (cursor ? previous : []).map((candidate) => [candidate.id, candidate]),
          );
          for (const candidate of result.importCandidates ?? [])
            unique.set(candidate.id, candidate);
          return [...unique.values()];
        });
        setNextCursor(result.importNextCursor === cursor ? undefined : result.importNextCursor);
      } else setFailure(true);
    } catch {
      if (revision === epoch.current) setFailure(true);
    } finally {
      if (revision === epoch.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  function startImport() {
    setLink("");
    setPreview(null);
    setFailure(false);
    setImporting(true);
    setCandidates([]);
    setNextCursor(undefined);
    if (onDiscover) void discover();
  }

  function startCreate() {
    if (!onCreate) return;
    if (!creationUncertain) {
      setTopicTitle("");
      setFirstMessage("");
    }
    setFailure(false);
    setCreating(true);
  }

  async function create() {
    if (!onCreate || !canCreate || inFlight.current) return;
    const revision = epoch.current;
    setFailure(false);
    inFlight.current = true;
    setBusy(true);
    Keyboard.dismiss();
    try {
      const result = await onCreate(titleValue, firstValue);
      if (revision !== epoch.current) return;
      if (result.status === "ready" && result.createdThreadId) {
        inFlight.current = false;
        onChoose(result.createdThreadId);
        close();
      } else if (
        result.status === "uncertain" ||
        result.status === "unavailable" ||
        result.status === "disconnected"
      ) {
        setCreationUncertain(true);
      } else {
        setFailure(true);
      }
    } catch {
      if (revision === epoch.current) setCreationUncertain(true);
    } finally {
      if (revision === epoch.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  async function submitLink(picked?: string) {
    const value = (picked ?? link).trim();
    if (!value || inFlight.current) return;
    const revision = epoch.current;
    const confirmed = picked === undefined && preview !== null;
    if (picked) setLink(value);
    inFlight.current = true;
    setFailure(false);
    setBusy(true);
    Keyboard.dismiss();
    try {
      const result = await (confirmed ? onImport : onPreview)(value);
      if (revision !== epoch.current) return;
      if (result.status !== "ready") {
        setFailure(true);
      } else if (confirmed) {
        if (result.importedThreadId) {
          onChoose(result.importedThreadId);
          close();
        } else {
          setFailure(true);
        }
      } else {
        setPreview(result);
      }
    } catch {
      if (revision === epoch.current) setFailure(true);
    } finally {
      if (revision === epoch.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  const width = Math.min(334, dims.width - 24);
  const left = Math.max(12, Math.min(dims.width - width - 12, (anchor?.center ?? 0) - width / 2));
  const top = Math.max(12, Math.min(dims.height - 220, (anchor?.bottom ?? 0) + 6));
  const maxHeight = Math.max(180, dims.height - top - 30);
  const title = threads.find((thread) => thread.id === current)?.title ?? gt("Topics");

  return (
    <>
      <View ref={trigger} collapsable={false} className="max-w-full">
        <Pressable
          testID="bot-topic-trigger"
          accessibilityRole="button"
          accessibilityLabel={gt("Switch topic: {topic}", { topic: title })}
          accessibilityState={{ expanded: anchor !== null }}
          onPress={open}
          className="min-h-9 flex-row items-center gap-2 rounded-lg border border-border bg-card px-3"
        >
          <Text
            numberOfLines={1}
            className="min-w-0 flex-shrink font-t3-medium text-sm text-foreground"
          >
            {title}
          </Text>
          <SymbolView
            name="chevron.down"
            size={12}
            tintColor={palette["--color-foreground-muted"]}
          />
        </Pressable>
      </View>
      {anchor !== null ? (
        <Modal
          transparent
          statusBarTranslucent
          navigationBarTranslucent
          animationType="fade"
          onRequestClose={close}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <Pressable
              testID="bot-topic-backdrop"
              accessibilityRole="button"
              accessibilityLabel={gt("Dismiss topic switcher")}
              onPress={close}
              className={
                importing || creating ? "absolute inset-0 bg-black/30" : "absolute inset-0"
              }
            />
            {creating ? (
              <View pointerEvents="box-none" className="flex-1 items-center justify-center px-3">
                <View
                  accessibilityViewIsModal
                  testID="bot-topic-create"
                  className="max-h-[85%] gap-3 rounded-2xl border border-border bg-card p-4 shadow-xl"
                  style={{ width }}
                >
                  <Text className="font-t3-semibold text-base text-foreground">
                    <T>New topic</T>
                  </Text>
                  <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
                    <View className="gap-2">
                      <TextInput
                        testID="bot-topic-title"
                        accessibilityLabel={gt("Topic title")}
                        placeholder={gt("Topic title")}
                        placeholderTextColor={palette["--color-foreground-muted"]}
                        value={topicTitle}
                        onChangeText={setTopicTitle}
                        editable={!busy && !creationUncertain}
                        className="min-h-12 rounded-lg border border-border px-3 text-sm text-foreground"
                      />
                      <TextInput
                        testID="bot-topic-first-message"
                        accessibilityLabel={gt("First message")}
                        placeholder={gt("First message")}
                        placeholderTextColor={palette["--color-foreground-muted"]}
                        value={firstMessage}
                        onChangeText={setFirstMessage}
                        multiline
                        editable={!busy && !creationUncertain}
                        className="min-h-20 rounded-lg border border-border px-3 py-2 text-sm text-foreground"
                      />
                    </View>
                  </ScrollView>
                  {busy ? <ActivityIndicator accessibilityLabel={gt("Creating topic")} /> : null}
                  {tooLong ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="text-sm text-danger-foreground"
                    >
                      <T>Shorten the title or first message.</T>
                    </Text>
                  ) : null}
                  {creationUncertain ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="text-sm text-danger-foreground"
                    >
                      <T>
                        Slack has not confirmed creation. It will not be sent again. Check recent
                        topics before starting another.
                      </T>
                    </Text>
                  ) : failure ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="text-sm text-danger-foreground"
                    >
                      <T>Could not create this topic. Check the title and first message.</T>
                    </Text>
                  ) : null}
                  <View className="flex-row items-center justify-end gap-2">
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={close}
                      className="min-h-11 justify-center px-2"
                    >
                      <Text className="text-sm text-muted-foreground">
                        <T>Cancel</T>
                      </Text>
                    </Pressable>
                    <Pressable
                      testID="bot-topic-create-submit"
                      accessibilityRole="button"
                      disabled={!canCreate}
                      onPress={() => void create()}
                      className="min-h-11 justify-center rounded-lg bg-primary/15 px-3 disabled:opacity-50"
                    >
                      <Text className="font-t3-medium text-sm text-primary">
                        <T>Create topic</T>
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : importing ? (
              <View pointerEvents="box-none" className="flex-1 items-center justify-center px-3">
                <View
                  accessibilityViewIsModal
                  testID="bot-topic-import"
                  className="max-h-[85%] gap-3 rounded-2xl border border-border bg-card p-4 shadow-xl"
                  style={{ width }}
                >
                  <Text className="font-t3-semibold text-base text-foreground">
                    <T>Import existing topic</T>
                  </Text>
                  {preview ? (
                    <ScrollView
                      className="max-h-52 rounded-lg bg-subtle p-2"
                      keyboardShouldPersistTaps="handled"
                    >
                      {preview.messages.map((message) => (
                        <View key={message.id} className="mb-2 gap-0.5">
                          <Text className="font-t3-semibold text-xs text-muted-foreground">
                            {message.role === "user" ? <T>You</T> : "小D"}
                          </Text>
                          <Text numberOfLines={4} className="text-sm text-foreground">
                            {message.text ||
                              message.images?.[0]?.name ||
                              message.outgoingFile?.name ||
                              gt("Attachment")}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  ) : onDiscover ? (
                    candidates.length || nextCursor ? (
                      <ScrollView className="max-h-52" keyboardShouldPersistTaps="handled">
                        {candidates.map((candidate) => (
                          <Pressable
                            key={candidate.id}
                            testID={`bot-topic-candidate-${candidate.id}`}
                            accessibilityRole="button"
                            disabled={busy}
                            onPress={() => void submitLink(candidate.link)}
                            className="min-h-11 justify-center rounded-lg px-2"
                          >
                            <Text numberOfLines={2} className="text-sm text-foreground">
                              {candidate.title}
                            </Text>
                          </Pressable>
                        ))}
                        {nextCursor ? (
                          <Pressable
                            testID="bot-topic-discover-more"
                            accessibilityRole="button"
                            disabled={busy}
                            onPress={() => void discover(nextCursor)}
                            className="min-h-11 justify-center px-2"
                          >
                            <Text className="text-sm text-primary">
                              <T>Load more</T>
                            </Text>
                          </Pressable>
                        ) : null}
                      </ScrollView>
                    ) : busy || failure ? null : (
                      <Text className="text-sm text-muted-foreground">
                        <T>No recent topics to import.</T>
                      </Text>
                    )
                  ) : (
                    <>
                      <Text className="text-sm text-muted-foreground">
                        <T>Paste a message link from your Slack direct message with 小D.</T>
                      </Text>
                      <TextInput
                        testID="bot-topic-link"
                        accessibilityLabel={gt("Slack message link")}
                        placeholder={gt("Slack message link")}
                        placeholderTextColor={palette["--color-foreground-muted"]}
                        value={link}
                        onChangeText={(value) => {
                          setLink(value);
                          setFailure(false);
                        }}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        editable={!busy}
                        returnKeyType="go"
                        onSubmitEditing={() => void submitLink()}
                        className="min-h-12 rounded-lg border border-border px-3 text-sm text-foreground"
                      />
                    </>
                  )}
                  {busy ? <ActivityIndicator accessibilityLabel={gt("Loading topic")} /> : null}
                  {failure ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="text-sm text-danger-foreground"
                    >
                      {onDiscover ? (
                        <T>Could not load Slack topics. Try again.</T>
                      ) : (
                        <T>Could not load this topic. Check the link and try again.</T>
                      )}
                    </Text>
                  ) : null}
                  <View className="flex-row items-center justify-end gap-2">
                    <Pressable
                      accessibilityRole="button"
                      onPress={close}
                      className="min-h-11 justify-center px-2"
                    >
                      <Text className="text-sm text-muted-foreground">
                        <T>Cancel</T>
                      </Text>
                    </Pressable>
                    {onDiscover && !preview ? (
                      <Pressable
                        testID="bot-topic-discover-refresh"
                        accessibilityRole="button"
                        onPress={() => void discover()}
                        disabled={busy}
                        className="min-h-11 justify-center px-2"
                      >
                        <Text className="text-sm text-primary">
                          <T>Refresh</T>
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        testID="bot-topic-submit"
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !canAct }}
                        disabled={!canAct}
                        onPress={() => void submitLink()}
                        className="min-h-11 justify-center rounded-lg bg-primary/15 px-3 disabled:opacity-50"
                      >
                        <Text className="font-t3-medium text-sm text-primary">
                          {preview ? <T>Confirm import</T> : <T>Preview topic</T>}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>
            ) : (
              <View
                accessibilityViewIsModal
                testID="bot-topic-popup"
                className="absolute gap-1 rounded-2xl border border-border bg-card p-2 shadow-xl"
                style={{ left, top, width, maxHeight, elevation: 12 }}
              >
                <Text className="px-2 py-1 font-t3-semibold text-base text-foreground">
                  <T>Switch topic</T>
                </Text>
                <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
                  {threads.map((thread) => (
                    <Pressable
                      key={thread.id}
                      testID={`bot-topic-${thread.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={
                        thread.unread && thread.id !== current
                          ? gt("{topic}, unread", { topic: thread.title })
                          : thread.title
                      }
                      accessibilityState={{ selected: thread.id === current }}
                      onPress={() => {
                        close();
                        if (thread.id !== current) onChoose(thread.id);
                      }}
                      className={`min-h-11 flex-row items-center gap-2 rounded-lg px-2 ${thread.id === current ? "bg-primary/15" : ""}`}
                    >
                      <Text numberOfLines={1} className="min-w-0 flex-1 text-sm text-foreground">
                        {thread.title}
                      </Text>
                      {thread.id === current ? (
                        <SymbolView
                          name="checkmark"
                          size={14}
                          tintColor={palette["--color-primary"]}
                        />
                      ) : thread.unread ? (
                        <View
                          testID={`bot-topic-unread-${thread.id}`}
                          className="size-2 rounded-full bg-emerald-600 dark:bg-emerald-400"
                        />
                      ) : null}
                    </Pressable>
                  ))}
                </ScrollView>
                <View className="flex-row items-center border-t border-border pt-1">
                  <Pressable
                    accessibilityRole="button"
                    testID="bot-topic-create-open"
                    accessibilityState={{ disabled: !onCreate }}
                    accessibilityHint={
                      onCreate ? undefined : gt("Creating new topics is not available yet")
                    }
                    disabled={!onCreate}
                    onPress={startCreate}
                    className="min-h-11 flex-1 items-center justify-center"
                  >
                    <Text
                      className={
                        onCreate
                          ? "text-xs text-primary"
                          : "text-xs text-muted-foreground opacity-60"
                      }
                    >
                      <T>New topic</T>
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="bot-topic-import-open"
                    accessibilityRole="button"
                    onPress={startImport}
                    className="min-h-11 flex-1 items-center justify-center"
                  >
                    <Text className="text-xs text-primary">
                      <T>Import existing topic</T>
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </>
  );
}
