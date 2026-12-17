// @effect-diagnostics cryptoRandomUUID:off - The browser assigns local attachment IDs outside an Effect runtime.
import {
  ComposerAttachButton,
  ComposerAttachmentFileList,
  ComposerFilePreviewDialog,
} from "../chat/ComposerAttachmentStrip";
import type { ComposerFileAttachment } from "../../composerDraftStore";
import { PaperclipIcon } from "lucide-react";
import {
  ChatAttachmentId,
  SLACK_DOT_MAX_FILE_BYTES,
  SLACK_DOT_MAX_FILE_MIB,
  ThreadId,
  MessageId,
  type EnvironmentId,
  type SlackDotImage,
} from "@lynxus-pro/contracts";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ComposerPromptEditorTiptap,
  type ComposerPromptEditorHandle,
} from "../ComposerPromptEditorTiptap";
import { ComposerPrimaryActions } from "../chat/ComposerPrimaryActions";
import { ExpandedImageDialog } from "../chat/ExpandedImageDialog";
import { AttachmentImage } from "../media/AttachmentImage";
import type { LegendListRef } from "@legendapp/list/react";
import type { TimelineEntry } from "../../session-logic";
import { ChatCanvas } from "../chat/ChatCanvas";
import { createChatCanvasStore } from "../chat/canvasStore";
import { MessagesTimeline } from "../chat/MessagesTimeline";
import { ComposerSurface } from "../chat/ComposerSurface";
import { ExternalConversation } from "../chat/externalConversation";
import { splitTransferredFiles } from "../chat/workspaceFileDrop";
import { useClientSettings, useEnvironmentSettings } from "../../hooks/useSettings";
import { useTheme } from "../../hooks/useTheme";
import { quoteSlackDotReply } from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import { SidebarInset, SidebarTrigger } from "../ui/sidebar";
import { BotAvatar } from "./PinnedBotSession";
import { useMarkBotVisible } from "./botPresence";
import { DotMascotAvatar } from "./DotMascotAvatar";
import { BotTopicSwitcher } from "./BotTopicSwitcher";
import { useSlackDotWorkspace } from "./useSlackDotWorkspace";

const EMPTY_CONTEXT = new Map();
const EMPTY_SKILLS = [] as const;
const noOp = () => {};
type LoadImage = (
  threadId: string,
  fileId: string,
  size?: "thumbnail" | "large",
) => Promise<string | undefined>;
const validImage = (data: string | undefined): data is string =>
  !!data && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(data);

export function DesktopBotThreadPane({ environmentId }: { readonly environmentId: EnvironmentId }) {
  return (
    <SidebarInset className="flex h-dvh min-h-0 flex-col">
      <BotWorkspace key={environmentId} environmentId={environmentId} />
    </SidebarInset>
  );
}

function ImageAttachment({
  image,
  threadId,
  loadImage,
}: {
  image: SlackDotImage;
  threadId: string;
  loadImage: LoadImage;
}) {
  const [source, setSource] = useState<string | null>();
  const [expanded, setExpanded] = useState<string | null>(null);
  const expansion = useRef(0);
  useEffect(
    () => () => {
      expansion.current++;
    },
    [],
  );
  const [retry, setRetry] = useState(0);
  const [nearViewport, setNearViewport] = useState(false);
  const placeholder = useRef<HTMLParagraphElement>(null);
  const gt = useGT();
  useEffect(() => {
    if (nearViewport || !placeholder.current) return;
    const observer = new IntersectionObserver(
      (items) => {
        if (items.some((item) => item.isIntersecting)) setNearViewport(true);
      },
      { rootMargin: "320px" },
    );
    observer.observe(placeholder.current);
    return () => observer.disconnect();
  }, [nearViewport]);
  useEffect(() => {
    if (!nearViewport) return;
    let active = true;
    void loadImage(threadId, image.id, "thumbnail")
      .then((data) => {
        if (active) setSource(validImage(data) ? data : null);
      })
      .catch(() => {
        if (active) setSource(null);
      });
    return () => {
      active = false;
    };
  }, [threadId, image.id, loadImage, retry, nearViewport]);
  if (source === null)
    return (
      <button
        type="button"
        className="rounded-lg border border-border px-2 py-1 text-start text-xs text-muted-foreground hover:bg-muted"
        onClick={() => {
          setSource(undefined);
          setRetry((count) => count + 1);
        }}
      >
        {gt("Image unavailable: {name}. Retry", { name: image.name })}
      </button>
    );
  return source ? (
    <>
      <button
        type="button"
        data-bot-thumbnail=""
        aria-label={gt("Preview {label}", { label: image.name })}
        className="flex h-24 w-32 max-w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border border-border/80 bg-muted/55 focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => {
          const current = ++expansion.current;
          setExpanded(source);
          void loadImage(threadId, image.id, "large")
            .then((data) => {
              if (current === expansion.current && validImage(data)) setExpanded(data);
            })
            .catch(() => {
              /* The existing thumbnail remains usable in the viewer. */
            });
        }}
      >
        <AttachmentImage
          name={image.name}
          alt={image.name}
          src={source}
          decoding="async"
          className="size-full object-contain"
        />
      </button>
      {expanded ? (
        <ExpandedImageDialog
          preview={{ index: 0, images: [{ name: image.name, src: expanded }] }}
          onClose={() => {
            expansion.current++;
            setExpanded(null);
          }}
        />
      ) : null}
    </>
  ) : (
    <p ref={placeholder} className="text-xs text-muted-foreground" role="status">
      <T>Loading image…</T>
    </p>
  );
}

export function BotWorkspace({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const richTextEnabled = useClientSettings((settings) => settings.composerRichTextEnabled);
  const gt = useGT();
  const bot = useSlackDotWorkspace(environmentId);
  const [cursor, setCursor] = useState(0);
  const editor = useRef<ComposerPromptEditorHandle>(null);
  const listRef = useRef<LegendListRef>(null);
  const [canvas] = useState(createChatCanvasStore);
  const [isAtEnd, setAtEnd] = useState(true);
  const { resolvedTheme } = useTheme();
  const timestampFormat = useEnvironmentSettings(
    environmentId,
    (settings) => settings.timestampFormat,
  );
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
    bot.result.status === "ready" && bot.current !== null && !bot.loadingMessages,
    bot.historyLoaded && isAtEnd ? bot.action.markTopicSeen : undefined,
  );
  const material = useMemo(
    () => ({
      byId: new Map(messages.map((entry) => [entry.id, entry])),
      entries: messages.map((entry): TimelineEntry => {
        const timestamp = new Date(entry.at).toISOString();
        return {
          kind: "message",
          id: entry.id,
          createdAt: timestamp,
          message: {
            id: MessageId.make(entry.id),
            role: entry.role === "user" ? "user" : "assistant",
            runId: null,
            streaming: false,
            text: entry.text,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        };
      }),
    }),
    [messages],
  );
  const picker = useRef<HTMLInputElement>(null);
  type AttachmentDraft = {
    attachment?: ComposerFileAttachment | null;
    previewFile?: string | null;
    fileError?: string | null;
  };
  const [attachmentDrafts, setAttachmentDrafts] = useState<ReadonlyMap<string, AttachmentDraft>>(
    () => new Map(),
  );
  const [reading, setReading] = useState(false);
  const sendLocked = useRef(false);
  const uploadAllowed = bot.result.canUploadFile === true;
  const binding = `${bot.result.draftScope ?? ""}:${bot.current ?? ""}`;
  const currentBinding = useRef(binding);
  currentBinding.current = binding;
  const { attachment, previewFile, fileError } = attachmentDrafts.get(binding) ?? {};
  // Async handlers retain their render's original scope, even after the user switches topics.
  function updateAttachmentDraft(patch: AttachmentDraft) {
    setAttachmentDrafts((previous) => {
      const next = new Map(previous);
      const value = { ...previous.get(binding), ...patch };
      if (value.attachment || value.previewFile || value.fileError) next.set(binding, value);
      else next.delete(binding);
      return next;
    });
  }
  const canSubmit = !reading && (attachment ? bot.canSendFile : bot.canSend);
  const chooseFile = (file: File) => {
    if (bot.busy || sendLocked.current) return;
    if (!uploadAllowed) {
      updateAttachmentDraft({ fileError: gt("Reconnect Slack on Desktop once to send files.") });
      return;
    }
    if (!file.size || file.size > SLACK_DOT_MAX_FILE_BYTES || file.name.length > 160) {
      updateAttachmentDraft({
        fileError: gt("Choose a non-empty file no larger than {limit} MiB.", {
          limit: SLACK_DOT_MAX_FILE_MIB,
        }),
      });
      return;
    }
    updateAttachmentDraft({
      fileError: null,
      previewFile: null,
      attachment: {
        type: "file",
        id: ChatAttachmentId.make(crypto.randomUUID()),
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        file,
      },
    });
  };
  async function submit() {
    if (!canSubmit || sendLocked.current) return;
    if (!attachment?.file) {
      await bot.action.send();
      return;
    }
    sendLocked.current = true;
    setReading(true);
    try {
      const bytes = new Uint8Array(await attachment.file.arrayBuffer());
      let digits = "";
      for (let start = 0; start < bytes.length; start += 8192)
        digits += String.fromCharCode(...bytes.subarray(start, start + 8192));
      if (
        currentBinding.current === binding &&
        (await bot.action.send({ name: attachment.name, base64: btoa(digits) }, binding))
      ) {
        updateAttachmentDraft({ attachment: null, previewFile: null });
      }
    } catch {
      updateAttachmentDraft({ fileError: gt("Could not read this file.") });
    } finally {
      sendLocked.current = false;
      setReading(false);
    }
  }
  const ready = bot.result.status === "ready";
  const enabled = bot.current !== null && ready && !bot.busy;
  const fixedThreadId = bot.result.fixedThreadId;
  const supportsTopics = bot.result.supportsTopics === true;
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- Select the default on an external workspace when the host starts advertising a fixed topic.
  useEffect(() => {
    if (fixedThreadId && fixedThreadId !== bot.current && (!supportsTopics || !bot.current)) {
      bot.action.choose(fixedThreadId);
    }
  }, [bot.action, bot.current, fixedThreadId, supportsTopics]);
  return (
    <>
      <header
        data-bot-header=""
        className="drag-region grid min-h-[max(4rem,var(--workspace-topbar-height,4rem))] shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center bg-transparent px-4"
      >
        <div className="justify-self-start">
          <SidebarTrigger
            className="md:hidden [-webkit-app-region:no-drag]"
            aria-label={gt("Toggle main sidebar")}
          />
        </div>
        <div
          data-bot-centered-title=""
          className="flex min-w-0 flex-col items-center justify-center gap-0.5 py-1"
        >
          <DotMascotAvatar
            size={36}
            motion={ready}
            fallback={<BotAvatar url={bot.result.avatarUrl} className="size-9" />}
          />
          <h1 className="max-w-full truncate text-[10px] font-medium leading-tight">小D</h1>
          {ready && supportsTopics ? (
            <BotTopicSwitcher
              key={bot.result.draftScope}
              current={bot.current}
              threads={bot.result.threads}
              choose={bot.action.choose}
              supportsDiscovery={bot.result.supportsTopicDiscovery === true}
              supportsCreation={bot.result.supportsTopicCreation === true}
              discoverTopics={bot.action.discoverTopics}
              createTopic={bot.action.createTopic}
              previewTopic={bot.action.previewTopic}
              importTopic={bot.action.importTopic}
            />
          ) : null}
        </div>
        {ready ? (
          <span className="justify-self-end text-xs text-muted-foreground">
            <T>Connected</T>
          </span>
        ) : null}
      </header>
      <ChatCanvas store={canvas} threadRef={null} preview={null} composerOverlayElement={null}>
        {bot.current ? (
          <ExternalConversation
            value={{
              author: (
                <div
                  data-bot-message-author=""
                  className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground"
                >
                  <BotAvatar url={bot.result.avatarUrl} className="size-6" />
                  <span>小D</span>
                </div>
              ),
              canReply: enabled,
              reply: ({ text }) => {
                bot.action.setDraft(quoteSlackDotReply(text, bot.draft));
                editor.current?.focusAtEnd();
              },
              renderAttachments: ({ id }) => {
                const item = material.byId.get(id);
                const own = item?.role === "user";
                // Wait for confirmation before fetching a sent file; documents and
                // unconfirmed uploads remain filename-only.
                const images = own && item.status !== "accepted" ? undefined : item?.images;
                if (images?.length)
                  return (
                    <div
                      data-bot-media-strip=""
                      className={
                        own
                          ? "mt-1.5 flex min-w-0 max-w-full flex-wrap justify-end gap-2"
                          : "mt-1.5 flex min-w-0 max-w-full flex-wrap gap-2"
                      }
                    >
                      {images.map((image) => (
                        <ImageAttachment
                          key={image.id}
                          image={image}
                          threadId={bot.current!}
                          loadImage={bot.action.loadImage}
                        />
                      ))}
                    </div>
                  );
                return item?.outgoingFile ? (
                  <div className="mt-1.5 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                    <PaperclipIcon className="size-3.5" aria-hidden="true" />
                    <span className="max-w-[80%] truncate">{item.outgoingFile.name}</span>
                  </div>
                ) : null;
              },
            }}
          >
            <MessagesTimeline
              listRef={listRef}
              timelineEntries={material.entries}
              routeThreadKey={`external-bot:${environmentId}:${bot.current}`}
              isWorking={false}
              announceTurnStatus={false}
              latestRun={null}
              turnDiffSummaries={EMPTY_SKILLS}
              onOpenThread={noOp}
              supportsConversationRollback={false}
              onRevertToTurnCount={noOp}
              isRevertingCheckpoint={false}
              onImageExpand={noOp}
              activeThreadEnvironmentId={environmentId}
              markdownCwd={undefined}
              resolvedTheme={resolvedTheme}
              timestampFormat={timestampFormat}
              workspaceRoot={undefined}
              runs={EMPTY_SKILLS}
              anchorMessageId={null}
              onAnchorReady={noOp}
              onAnchorSizeChanged={noOp}
              contentInsetEndAdjustment={8}
              onIsAtEndChange={setAtEnd}
              liveFollowEnabled={isAtEnd}
              emptyPlaceholderInset={0}
              topFadeEnabled
            />
          </ExternalConversation>
        ) : bot.initialLoading || ready ? (
          <p role="status" className="m-auto text-muted-foreground">
            <T>Connecting…</T>
          </p>
        ) : (
          <Link to="/settings/connections" className="m-auto text-muted-foreground underline">
            <T>Set up this connection in Settings.</T>
          </Link>
        )}
      </ChatCanvas>
      <div className="mx-auto w-full max-w-(--chat-content-max-width) px-4">
        {pendingMessage ? (
          <p role="status" className="text-xs text-muted-foreground">
            <T>Sending…</T>
          </p>
        ) : null}
        {bot.status === "uncertain" ? (
          <p role="status" className="text-sm text-destructive">
            <T>We could not confirm delivery. This message will not be resent automatically.</T>
          </p>
        ) : null}
        {bot.status === "disconnected" || bot.status === "unavailable" ? (
          <p role="status" className="text-sm text-muted-foreground">
            <T>The connection is unavailable. Your draft is kept.</T>
          </p>
        ) : null}
        {bot.status === "invalid" && !bot.initialLoading ? (
          <p role="status" className="text-sm text-destructive">
            <T>This message could not be sent. Try shortening it.</T>
          </p>
        ) : null}
      </div>
      {bot.current ? (
        <form
          className="mx-auto w-full max-w-(--chat-content-max-width) px-4 pb-4 pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <ComposerSurface.Shell>
            <ComposerSurface.Host>
              <ComposerSurface.Main className="flex flex-col px-3 py-2">
                <input
                  ref={picker}
                  type="file"
                  aria-label={gt("Files to attach")}
                  hidden
                  onChange={(event) => {
                    const picked = event.currentTarget.files?.[0];
                    if (picked) chooseFile(picked);
                    event.currentTarget.value = "";
                  }}
                />
                {attachment ? (
                  <ComposerAttachmentFileList
                    files={[attachment]}
                    resolvedTheme={resolvedTheme}
                    supportsAttachmentUploads={false}
                    maxFileAttachmentBytes={null}
                    fileStagingLimit={SLACK_DOT_MAX_FILE_BYTES}
                    environmentId={environmentId}
                    attachmentDraftTarget={{
                      environmentId,
                      threadId: ThreadId.make(`external-bot-${bot.current}`),
                    }}
                    canOperateThread={!bot.busy && !reading}
                    onPreviewFile={(id) => updateAttachmentDraft({ previewFile: id })}
                    onRemoveFile={() =>
                      updateAttachmentDraft({ attachment: null, previewFile: null })
                    }
                  />
                ) : null}
                {attachment && previewFile ? (
                  <ComposerFilePreviewDialog
                    file={attachment}
                    onRemove={() => updateAttachmentDraft({ attachment: null, previewFile: null })}
                    onPreviewFileIdChange={(id) => updateAttachmentDraft({ previewFile: id })}
                  />
                ) : null}
                {fileError ? (
                  <p role="alert" className="text-xs text-destructive">
                    {fileError}
                  </p>
                ) : null}
                <ComposerPromptEditorTiptap
                  key={bot.current}
                  value={bot.draft}
                  cursor={cursor}
                  editorRef={editor}
                  richTextEnabled={richTextEnabled}
                  contextRecords={EMPTY_CONTEXT}
                  skills={EMPTY_SKILLS}
                  disabled={!enabled}
                  placeholder={gt("Message")}
                  ariaLabel={gt("Message")}
                  onPaste={(event) => {
                    const { files } = splitTransferredFiles(event.clipboardData);
                    const picked =
                      files.find((file) => file.type.startsWith("image/")) ??
                      files[0] ??
                      event.clipboardData.files[0];
                    if (!picked) return;
                    // Let Tiptap preserve pasted text when a clipboard has both text and an image.
                    if (!event.clipboardData.getData("text/plain").trim()) event.preventDefault();
                    chooseFile(picked);
                  }}
                  containerClassName="min-w-0 flex-1"
                  className="min-h-12 max-h-40 overflow-y-auto px-1 py-2 text-sm"
                  onChange={(next, position) => {
                    setCursor(position);
                    bot.action.setDraft(next);
                  }}
                  onCommandKeyDown={(key, event) => {
                    if (key !== "Enter" || event.shiftKey || event.isComposing || !canSubmit)
                      return false;
                    void submit();
                    return true;
                  }}
                />
                <div className="flex items-center justify-between">
                  {uploadAllowed ? (
                    <ComposerAttachButton
                      onOpenPicker={() => {
                        if (!bot.busy && !reading) picker.current?.click();
                      }}
                    />
                  ) : (
                    <Link
                      to="/settings/connections"
                      aria-label={gt("Enable file attachments")}
                      title={gt("Enable file attachments")}
                      className="inline-flex size-8 items-center justify-center text-muted-foreground"
                    >
                      <PaperclipIcon className="size-4" />
                    </Link>
                  )}
                  <ComposerPrimaryActions
                    compact
                    canOperateThread={ready}
                    pendingAction={null}
                    isRunning={false}
                    canInterrupt={false}
                    isSendBusy={bot.busy || reading}
                    sendDisabledReason={null}
                    isEnvironmentUnavailable={!ready}
                    isPreparingWorktree={false}
                    hasSendableContent={canSubmit}
                    onPreviousPendingQuestion={noOp}
                    onInterrupt={noOp}
                  />
                </div>
              </ComposerSurface.Main>
            </ComposerSurface.Host>
          </ComposerSurface.Shell>
        </form>
      ) : null}
    </>
  );
}
