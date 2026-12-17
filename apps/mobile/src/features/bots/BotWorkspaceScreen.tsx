import type { NavigationProp } from "@react-navigation/native";
import { showBotNotificationPath } from "../agent-awareness/notificationNavigation";
import { botNotificationPath } from "../agent-awareness/notificationPayload";
import { SLACK_DOT_MAX_FILE_BYTES, SLACK_DOT_MAX_FILE_MIB } from "@lynxus-pro/contracts";
import { getDocumentAsync } from "expo-document-picker";
import { launchImageLibraryAsync } from "expo-image-picker";
import { ComposerAttachmentStrip } from "../../components/ComposerAttachmentStrip";
import type { DraftComposerFileAttachment } from "../../lib/composerImages";
import { File, Paths } from "expo-file-system";
import { uuidv4 } from "../../lib/uuid";
import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import { EnvironmentId, MessageId, ThreadId } from "@lynxus-pro/contracts";
import { useIsFocused, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { T, useGT } from "gt-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useComposerBottomInset } from "../../components/ComposerSurface";
import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import { useWorkspaceEnvironments } from "../../state/workspace";
import { ThreadFeed } from "../threads/ThreadFeed";
import { ExternalConversation } from "../threads/ExternalConversation";
import type { ThreadFeedEntry } from "../../lib/threadActivity";
import type { LegendListRef } from "@legendapp/list/react-native";
import { useKeyboardScrollToEnd } from "@legendapp/list/keyboard";
import { useSharedValue } from "react-native-reanimated";
import type { ComposerEditorHandle } from "../../native/T3ComposerEditor.types";
import { quoteSlackDotReply } from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import { MobileBotAuthor, MobileBotAvatar } from "./BotVisuals";
import { BotMessageAttachments, type OpenBotImage } from "./BotMessageAttachments";
import { DotMascotAvatar, FocusedDotMascotAvatar } from "./DotMascotAvatar";
import { useMarkBotVisible } from "./botPresence";
import { BotComposerDock } from "./BotComposerDock";
import { BotThreadStatus } from "./BotThreadStatus";
import { BotTopicSwitcher } from "./BotTopicSwitcher";
import { useSlackDotWorkspace } from "./useSlackDotWorkspace";

function useBotPalette() {
  const colors = useUniwindTheme();
  return {
    foreground: colors["--color-foreground"],
    muted: colors["--color-foreground-muted"],
    surface: colors["--color-subtle"],
    selected: colors["--color-thread-selected"],
  };
}

export function BotWorkspaceScreen({
  route,
}: StaticScreenProps<{ environmentId?: string; topicId?: string }>) {
  const navigation = useNavigation<NavigationProp<ReactNavigation.RootParamList, "Bots">>();
  const requestedTopicId = route.params?.topicId;
  const environments = useWorkspaceEnvironments();
  const supplied = route.params?.environmentId;
  const id = supplied
    ? EnvironmentId.make(supplied)
    : environments.find((item) => item.isEnabled && item.connectionState === "connected")
        ?.environmentId;
  return id ? (
    <ConnectedBotConversation
      key={id}
      environmentId={id}
      requestedTopicId={requestedTopicId}
      onTopicRequestHandled={() => navigation.setParams({ topicId: undefined })}
    />
  ) : (
    <SafeAreaView className="bg-screen" style={{ flex: 1 }}>
      <BotConversationHeader />
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 16 }}>
        <Text className="text-center text-sm text-muted-foreground">
          <T>Connect an environment to use Bot.</T>
        </Text>
      </View>
    </SafeAreaView>
  );
}

function BotConversationHeader({
  avatarUrl,
  connected = false,
  topics,
}: {
  readonly avatarUrl?: string | undefined;
  readonly connected?: boolean;
  readonly topics?: ReactNode;
}) {
  const navigation = useNavigation();
  const gt = useGT();
  const palette = useBotPalette();
  const fallback = (
    <MobileBotAvatar
      url={avatarUrl}
      size={36}
      palette={palette}
      fallback={<SymbolView name="robot" size={15} tintColor={palette.muted} />}
    />
  );
  return (
    <View testID="bot-header" className="min-h-16 flex-row items-center bg-transparent px-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt("Back")}
        onPress={() => {
          if (navigation.canGoBack()) navigation.goBack();
        }}
        className="size-11 items-center justify-center"
      >
        <SymbolView name="chevron.left" size={18} />
      </Pressable>
      <View
        testID="bot-centered-title"
        className="min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1"
      >
        {connected ? (
          <FocusedDotMascotAvatar size={36} fallback={fallback} />
        ) : (
          <DotMascotAvatar size={36} fallback={fallback} />
        )}
        <Text className="font-t3-medium text-[10px] text-foreground">小D</Text>
        {topics}
      </View>
      <View className="size-11" />
    </View>
  );
}

function ConnectedBotConversation({
  environmentId,
  requestedTopicId,
  onTopicRequestHandled,
}: {
  readonly environmentId: EnvironmentId;
  readonly requestedTopicId?: string | undefined;
  readonly onTopicRequestHandled: () => void;
}) {
  // The Bot may be hosted inside the expanded workspace detail pane. Mounting
  // that pane is the activation signal; its parent navigation focus can lag.
  const bot = useSlackDotWorkspace(environmentId);
  const focused = useIsFocused();
  const gt = useGT();
  const list = useRef<LegendListRef>(null);
  const [isAtEnd, setIsAtEnd] = useState(false);
  const editor = useRef<ComposerEditorHandle>(null);
  const { freeze } = useKeyboardScrollToEnd({ listRef: list });
  const composerBottomInset = useComposerBottomInset();
  const contentInsetEndAdjustment = useSharedValue(60 + composerBottomInset);
  const palette = useBotPalette();
  const sourceThreadId = ThreadId.make(`external-bot-${environmentId}-${bot.current ?? "pending"}`);
  const pendingMessage = bot.pendingMessage;
  const messages = useMemo(
    () =>
      pendingMessage && !bot.result.messages.some((msg) => msg.id === pendingMessage.id)
        ? [...bot.result.messages, pendingMessage]
        : bot.result.messages,
    [bot.result.messages, pendingMessage],
  );
  useMarkBotVisible(
    environmentId,
    bot.result,
    bot.result.status === "ready" && bot.current !== null && bot.historyLoaded,
    isAtEnd ? bot.action.markTopicSeen : undefined,
  );
  const material = useMemo(
    () => ({
      byId: new Map(messages.map((item) => [item.id, item])),
      entries: messages.map((item): ThreadFeedEntry => {
        const timestamp = new Date(item.at).toISOString();
        return {
          type: "message",
          id: item.id,
          createdAt: timestamp,
          message: {
            id: MessageId.make(item.id),
            role: item.role === "user" ? "user" : "assistant",
            text: item.text,
            attachments: [],
            runId: null,
            streaming: false,
            visibility: "local",
            sourceThreadId,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        };
      }),
    }),
    [messages, sourceThreadId],
  );
  const selection = bot.current;
  const fixedThread = bot.result.fixedThreadId;
  const supportsTopics = bot.result.supportsTopics === true;
  const [avatar, setAvatar] = useState<string>();
  const [imagePreview, setImagePreview] = useState<FilePreviewSource | null>(null);
  const previewRequest = useRef(0);
  const previewFile = useRef<File | null>(null);
  const [openingImage, setOpeningImage] = useState(false);
  function closePreview() {
    previewRequest.current++;
    setImagePreview(null);
    setOpeningImage(false);
    // Native FilePreview calls onRequestClose after its presentation is dismissed.
    const file = previewFile.current;
    previewFile.current = null;
    try {
      file?.delete();
    } catch {
      /* best-effort cache cleanup */
    }
  }
  useEffect(
    () => () => {
      previewRequest.current++;
      try {
        previewFile.current?.delete();
      } catch {
        /* cache is disposable */
      }
    },
    [],
  );
  const openImage: OpenBotImage = (image, threadId, thumbnail) => {
    if (imagePreview || openingImage) return;
    const requestId = ++previewRequest.current;
    setOpeningImage(true);
    void (async () => {
      try {
        const large = await bot.action
          .loadImage(threadId, image.id, "large")
          .catch(() => undefined);
        if (requestId !== previewRequest.current) return;
        const match =
          /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(large ?? "") ??
          /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(thumbnail);
        if (!match?.[1] || !match[2]) return;
        const extension = match[1] === "jpeg" ? "jpg" : match[1];
        const file = new File(Paths.cache, `lynxus-bot-preview-${uuidv4()}.${extension}`);
        file.create();
        try {
          await file.write(match[2], { encoding: "base64" });
        } catch (error) {
          try {
            file.delete();
          } catch {
            /* best-effort cache cleanup */
          }
          throw error;
        }
        if (requestId !== previewRequest.current) {
          try {
            file.delete();
          } catch {
            /* cache is disposable */
          }
          return;
        }
        previewFile.current = file;
        setImagePreview({
          kind: "image",
          name: image.name,
          mimeType: "image/" + match[1],
          uri: file.uri,
        });
      } finally {
        if (requestId === previewRequest.current) setOpeningImage(false);
      }
    })().catch(() => {
      /* Leave the thumbnail visible so opening can be retried. */
    });
  };
  useEffect(() => {
    if (requestedTopicId && bot.result.status === "ready") {
      const known =
        requestedTopicId === fixedThread ||
        (supportsTopics && bot.result.threads.some((topic) => topic.id === requestedTopicId));
      if (known) bot.action.choose(requestedTopicId);
      onTopicRequestHandled();
      if (known) return;
    }
    if (fixedThread && (!selection || (!supportsTopics && fixedThread !== selection))) {
      bot.action.choose(fixedThread);
    }
  }, [
    selection,
    fixedThread,
    supportsTopics,
    bot.action,
    bot.result.status,
    bot.result.threads,
    requestedTopicId,
    onTopicRequestHandled,
  ]);
  useEffect(() => {
    if (!focused || !selection) return;
    const path = botNotificationPath(environmentId, selection);
    if (path) return showBotNotificationPath(path);
  }, [environmentId, focused, selection]);
  useEffect(() => {
    if (bot.result.avatarUrl) setAvatar(bot.result.avatarUrl);
  }, [bot.result.avatarUrl]);
  const [attachments, setAttachments] = useState<ReadonlyMap<string, DraftComposerFileAttachment>>(
    () => new Map(),
  );
  const [reading, setReading] = useState(false);
  const [fileErrors, setFileErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const submitLock = useRef(false);
  const binding = `${bot.result.draftScope ?? ""}:${selection ?? ""}`;
  const currentBinding = useRef(binding);
  currentBinding.current = binding;
  const attachment = attachments.get(binding);
  const fileError = fileErrors.get(binding);
  const setAttachment = (value: DraftComposerFileAttachment | null) =>
    setAttachments((previous) => {
      const next = new Map(previous);
      if (value) next.set(binding, value);
      else next.delete(binding);
      return next;
    });
  const setFileError = (value: string | null) =>
    setFileErrors((previous) => {
      const next = new Map(previous);
      if (value) next.set(binding, value);
      else next.delete(binding);
      return next;
    });
  const [pendingPastedImages, setPendingPastedImages] = useState(0);
  const ready = bot.result.status === "ready" && bot.refreshFailure === null;
  const canSubmit =
    pendingPastedImages === 0 &&
    !reading &&
    (attachment
      ? !bot.busy &&
        ready &&
        bot.status !== "uncertain" &&
        !messages.some((message) => message.status === "uncertain")
      : bot.canSend);
  function stageFile(uri: string, fileName?: string | null, mimeType?: string | null) {
    if (bot.busy || submitLock.current || currentBinding.current !== binding) return;
    const file = new File(uri);
    const name = fileName || file.name || "attachment";
    if (!file.size || file.size > SLACK_DOT_MAX_FILE_BYTES || name.length > 160) {
      setFileError(
        gt("Choose a non-empty file no larger than {limit} MiB.", {
          limit: SLACK_DOT_MAX_FILE_MIB,
        }),
      );
      return;
    }
    setFileError(null);
    setAttachment({
      type: "file",
      id: uuidv4(),
      name,
      fileUri: file.uri,
      sizeBytes: file.size,
      mimeType: mimeType || file.type || "application/octet-stream",
    });
  }
  function pasteImages(uris: ReadonlyArray<string>) {
    const uri = uris[0];
    if (!uri) return;
    try {
      stageFile(uri);
    } catch {
      setFileError(gt("Could not read a pasted image."));
    }
  }
  async function pickFile(kind: "media" | "document") {
    if (bot.busy || submitLock.current) return;
    try {
      const asset =
        kind === "media"
          ? (await launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 1 }))
              .assets?.[0]
          : (await getDocumentAsync({ copyToCacheDirectory: true })).assets?.[0];
      if (!asset) return;
      stageFile(asset.uri, "name" in asset ? asset.name : asset.fileName, asset.mimeType);
    } catch {
      setFileError(gt("Could not read this file."));
    }
  }
  async function submit() {
    if (!canSubmit || submitLock.current) return;
    if (!attachment) {
      await bot.action.send();
      return;
    }
    // Attachments can always be picked. Slack can still require a one-time
    // reauthorization on installations whose old grant lacks files:write.
    if (bot.result.canUploadFile !== true) {
      setFileError(gt("Reconnect Slack on Desktop once to send files. Your attachment is kept."));
      return;
    }
    if (!bot.canSendFile) return;
    setFileError(null);
    submitLock.current = true;
    setReading(true);
    try {
      const file = new File(attachment.fileUri);
      if (!file.size || file.size > SLACK_DOT_MAX_FILE_BYTES) throw new Error("bad_file");
      const base64 = await file.base64();
      if (
        currentBinding.current === binding &&
        (await bot.action.send({ name: attachment.name, base64 }, binding))
      ) {
        setAttachment(null);
      }
    } catch {
      setFileError(gt("Could not read this file."));
    } finally {
      submitLock.current = false;
      setReading(false);
    }
  }
  const starting =
    bot.initialLoading || bot.loadingMessages || (ready && !!fixedThread && !selection);
  const noHistory =
    !bot.historyLoaded &&
    !messages.length &&
    ((ready && !fixedThread && !selection) ||
      ["disconnected", "unavailable", "invalid", "denied"].includes(bot.status));
  return (
    <SafeAreaView className="bg-screen" style={{ flex: 1 }} edges={["top"]}>
      <BotConversationHeader
        avatarUrl={avatar}
        connected={ready}
        topics={
          supportsTopics && bot.result.status === "ready" ? (
            <BotTopicSwitcher
              current={selection}
              threads={bot.result.threads}
              onChoose={bot.action.choose}
              onPreview={bot.action.previewTopic}
              onImport={bot.action.importTopic}
              onDiscover={bot.result.supportsTopicDiscovery ? bot.action.discoverTopics : undefined}
              onCreate={bot.result.supportsTopicCreation ? bot.action.createTopic : undefined}
            />
          ) : null
        }
      />
      <View style={{ flex: 1 }}>
        {selection && !starting && !noHistory ? (
          <>
            <ExternalConversation
              value={{
                author: (
                  <MobileBotAuthor
                    url={avatar}
                    palette={palette}
                    fallback={<SymbolView name="robot" size={12} tintColor={palette.muted} />}
                  />
                ),
                canReply: ready && !bot.busy,
                reply: ({ text }) => {
                  bot.action.setDraft(quoteSlackDotReply(text, bot.draft));
                  editor.current?.focus();
                },
                renderAttachments: ({ id }) => (
                  <BotMessageAttachments
                    message={material.byId.get(id)}
                    threadId={selection}
                    loadImage={bot.action.loadImage}
                    openImage={openImage}
                  />
                ),
              }}
            >
              <ThreadFeed
                key={selection}
                environmentId={environmentId}
                threadId={sourceThreadId}
                threadTitle="小D"
                detailRef={null}
                feed={material.entries}
                queuedMessages={[]}
                dispatchingMessageId={null}
                onEditPendingMessage={null}
                contentPresentation={{ kind: "ready" }}
                latestRun={null}
                activeWorkStartedAt={null}
                listRef={list}
                onIsAtEndChange={setIsAtEnd}
                freeze={freeze}
                anchorMessageId={null}
                contentInsetEndAdjustment={contentInsetEndAdjustment}
                keyboardOffset={composerBottomInset}
                contentMaxWidth={690}
              />
            </ExternalConversation>
            <BotComposerDock
              key={selection}
              editor={editor}
              draft={bot.draft}
              readOnly={bot.busy || !ready}
              pickerDisabled={!ready || bot.busy || reading}
              canSubmit={canSubmit}
              bottomInset={composerBottomInset}
              onHeightChange={(height) => contentInsetEndAdjustment.set(height)}
              onChangeDraft={bot.action.setDraft}
              onPickMedia={() => pickFile("media")}
              onPickFiles={() => pickFile("document")}
              onPasteImages={pasteImages}
              onPasteImagesPending={(delta) =>
                setPendingPastedImages((count) => Math.max(0, count + delta))
              }
              onSubmit={() => void submit()}
              accessory={
                <>
                  {pendingMessage ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="px-4 pb-2 text-xs text-muted-foreground"
                    >
                      <T>Sending…</T>
                    </Text>
                  ) : null}
                  {["uncertain", "disconnected", "unavailable", "invalid"].includes(bot.status) ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="px-4 pb-2 text-xs text-muted-foreground"
                    >
                      {bot.status === "uncertain" ? (
                        <T>
                          We could not confirm delivery. This message will not be resent
                          automatically.
                        </T>
                      ) : bot.status === "invalid" ? (
                        <T>This message could not be sent. Try shortening it.</T>
                      ) : (
                        <T>The connection is unavailable. Your draft is kept.</T>
                      )}
                    </Text>
                  ) : null}
                  {bot.refreshFailure || bot.status === "uncertain" ? (
                    <Pressable
                      accessibilityRole="button"
                      className="self-start px-4 pb-2"
                      onPress={() => void bot.action.refresh()}
                    >
                      <Text className="text-xs text-primary">
                        <T>Retry</T>
                      </Text>
                    </Pressable>
                  ) : null}
                  {openingImage ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="px-4 pb-2 text-xs text-muted-foreground"
                    >
                      <T>Loading image…</T>
                    </Text>
                  ) : null}
                  {attachment ? (
                    <ComposerAttachmentStrip
                      attachments={[attachment]}
                      onRemove={() => {
                        if (!submitLock.current && !bot.busy) {
                          setAttachment(null);
                          setFileError(null);
                        }
                      }}
                      onPressPreview={setImagePreview}
                      onPressDocument={(file) =>
                        setImagePreview({
                          kind: file.mimeType === "application/pdf" ? "pdf" : "document",
                          name: file.name,
                          mimeType: file.mimeType,
                          uri: file.fileUri,
                        })
                      }
                    />
                  ) : null}
                  {fileError ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      className="px-2 text-xs text-danger-foreground"
                    >
                      {fileError}
                    </Text>
                  ) : null}
                </>
              }
            />
          </>
        ) : (
          <BotThreadStatus
            status={starting ? "loading" : noHistory ? "unavailable" : "unconfigured"}
            onRetry={() => void bot.action.refresh()}
          />
        )}
      </View>
      <FilePreviewModal source={imagePreview} onRequestClose={closePreview} />
    </SafeAreaView>
  );
}
