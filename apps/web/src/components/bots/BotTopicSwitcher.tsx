import type { SlackDotResult } from "@lynxus-pro/contracts";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, LinkIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";

interface BotTopicSwitcherProps {
  current: string | null;
  threads: SlackDotResult["threads"];
  choose: (id: string) => void;
  supportsDiscovery: boolean;
  supportsCreation: boolean;
  discoverTopics: (cursor?: string) => Promise<SlackDotResult>;
  createTopic: (title: string, text: string) => Promise<SlackDotResult>;
  previewTopic: (link: string) => Promise<SlackDotResult>;
  importTopic: (link: string) => Promise<SlackDotResult>;
}

export function BotTopicSwitcher({
  current,
  threads,
  choose,
  supportsDiscovery,
  supportsCreation,
  discoverTopics,
  createTopic,
  previewTopic,
  importTopic,
}: BotTopicSwitcherProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"topics" | "import" | "create">("topics");
  const [candidates, setCandidates] = useState<SlackDotResult["importCandidates"]>();
  const [nextCursor, setNextCursor] = useState<string>();
  const [title, setTitle] = useState("");
  const [firstMessage, setFirstMessage] = useState("");
  const [uncertainCreation, setUncertainCreation] = useState(false);
  const creationPending = useRef(false);
  const uncertainAttempts = useRef(new Set<string>());
  const [link, setLink] = useState("");
  const [preview, setPreview] = useState<SlackDotResult["messages"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"invalid" | "unavailable">();
  const operation = useRef(0);
  const inFlight = useRef(false);
  const activeTopic = threads.find((thread) => thread.id === current);
  const label = activeTopic?.title || gt("Topics");
  const dotName = "小D";

  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- Invalidate in-flight Slack preview/import continuations when this popup unmounts.
  useEffect(
    () => () => {
      operation.current++;
    },
    [],
  );

  function setPopupOpen(next: boolean) {
    if (!next && creationPending.current) return;
    setOpen(next);
    if (!next) {
      operation.current++;
      inFlight.current = false;
      setBusy(false);
      setStep("topics");
      setCandidates(undefined);
      setNextCursor(undefined);
      setUncertainCreation(false);
      setTitle("");
      setFirstMessage("");
      setLink("");
      setPreview(undefined);
      setError(undefined);
    }
  }

  async function runTopicRequest(
    request: () => Promise<SlackDotResult>,
    handle: (result: SlackDotResult) => void,
  ) {
    if (inFlight.current) return;
    const id = ++operation.current;
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await request();
      if (id === operation.current) handle(result);
    } catch {
      if (id === operation.current) setError("unavailable");
    } finally {
      if (id === operation.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  function loadCandidates(cursor?: string) {
    void runTopicRequest(
      () => discoverTopics(cursor),
      (result) => {
        if (result.status !== "ready") {
          setError("unavailable");
          return;
        }
        const rows = result.importCandidates ?? [];
        setCandidates((previous) =>
          cursor
            ? [
                ...new Map(
                  [...(previous ?? []), ...rows].map((candidate) => [candidate.id, candidate]),
                ).values(),
              ]
            : rows,
        );
        setNextCursor(result.importNextCursor);
      },
    );
  }

  function submitImport(selectedLink = link) {
    const value = selectedLink.trim();
    if (!value) return;
    if (preview === undefined) {
      setLink(value);
      void runTopicRequest(
        () => previewTopic(value),
        (result) => {
          if (result.status !== "ready" || result.messages.length === 0) {
            setError(result.status === "invalid" ? "invalid" : "unavailable");
            return;
          }
          setPreview(result.messages);
        },
      );
      return;
    }
    void runTopicRequest(
      () => importTopic(value),
      (result) => {
        if (result.status !== "ready" || !result.importedThreadId) {
          setError(result.status === "invalid" ? "invalid" : "unavailable");
          return;
        }
        choose(result.importedThreadId);
        setPopupOpen(false);
      },
    );
  }

  function submitCreate() {
    const name = title.trim();
    const body = firstMessage.trim();
    if (!name || !body || uncertainCreation || creationPending.current || inFlight.current) return;
    const key = JSON.stringify([name, body]);
    if (uncertainAttempts.current.has(key)) {
      setUncertainCreation(true);
      return;
    }
    if (Array.from(name).length > 80 || new TextEncoder().encode(body).byteLength > 4000) {
      setError("invalid");
      return;
    }
    creationPending.current = true;
    void runTopicRequest(
      async () => {
        try {
          return await createTopic(name, body);
        } catch {
          return { status: "uncertain", threads: [], messages: [] };
        }
      },
      (result) => {
        creationPending.current = false;
        if (result.status === "ready" && result.createdThreadId) {
          choose(result.createdThreadId);
          setPopupOpen(false);
        } else if (result.status === "uncertain" || result.status === "ready") {
          uncertainAttempts.current.add(key);
          setUncertainCreation(true);
        } else {
          setError(result.status === "invalid" ? "invalid" : "unavailable");
        }
      },
    );
  }

  function back() {
    if (step === "import" && supportsDiscovery && preview !== undefined) {
      setPreview(undefined);
      setLink("");
      setError(undefined);
      return;
    }
    setStep("topics");
    setUncertainCreation(false);
    setPreview(undefined);
    setError(undefined);
    setLink("");
    setTitle("");
    setFirstMessage("");
  }

  return (
    <Popover open={open} onOpenChange={setPopupOpen}>
      <PopoverTrigger
        aria-label={gt("Switch topic: {topic}", { topic: label })}
        title={label}
        render={
          <button
            type="button"
            className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none data-[popup-open]:bg-accent [-webkit-app-region:no-drag]"
          />
        }
      >
        <span className="truncate">{label}</span>
        <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverPopup
        width="md"
        padding="none"
        className="max-w-[calc(100vw-1.25rem)]"
        sideOffset={6}
        touchBackdrop
      >
        <div className="space-y-2 p-2">
          <div className="flex items-baseline justify-between gap-2 px-1 py-1">
            <PopoverTitle>
              {step === "import" ? (
                <T>Import existing topic</T>
              ) : step === "create" ? (
                <T>New topic</T>
              ) : (
                <T>Switch topic</T>
              )}
            </PopoverTitle>
          </div>
          {step === "import" ? (
            <form
              className="space-y-2 px-1 pb-1"
              onSubmit={(event) => {
                event.preventDefault();
                void submitImport();
              }}
            >
              {!supportsDiscovery ? (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium">
                    <T>Slack message link</T>
                  </span>
                  <input
                    type="url"
                    required
                    maxLength={1024}
                    readOnly={preview !== undefined || busy}
                    value={link}
                    placeholder="https://…"
                    onChange={(event) => {
                      setLink(event.target.value);
                      setError(undefined);
                    }}
                    className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                  />
                </label>
              ) : preview === undefined ? (
                <>
                  {busy ? (
                    <p role="status" className="p-2 text-xs text-muted-foreground">
                      <T>Loading…</T>
                    </p>
                  ) : null}
                  {candidates?.length === 0 ? (
                    <p className="p-2 text-xs text-muted-foreground">
                      <T>No other Slack topics found.</T>
                    </p>
                  ) : null}
                  {candidates?.length ? (
                    <ul className="max-h-52 space-y-0.5 overflow-y-auto">
                      {candidates.map((candidate) => (
                        <li key={candidate.id}>
                          <button
                            type="button"
                            disabled={busy}
                            className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-start text-sm text-foreground hover:bg-accent disabled:opacity-60"
                            onClick={() => submitImport(candidate.link)}
                          >
                            <span className="min-w-0 flex-1 truncate">{candidate.title}</span>
                            {candidate.updatedAt > 0 ? (
                              <time className="shrink-0 text-xs text-muted-foreground">
                                {new Intl.DateTimeFormat(undefined, {
                                  month: "short",
                                  day: "numeric",
                                }).format(candidate.updatedAt)}
                              </time>
                            ) : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {nextCursor ? (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-md px-2 py-1.5 text-xs text-primary hover:bg-accent disabled:opacity-50"
                      onClick={() => loadCandidates(nextCursor)}
                    >
                      <T>Load more</T>
                    </button>
                  ) : null}
                  {!busy && candidates === undefined && error ? (
                    <button
                      type="button"
                      className="rounded-md px-2 py-1.5 text-xs text-primary hover:bg-accent"
                      onClick={() => loadCandidates()}
                    >
                      <T>Retry</T>
                    </button>
                  ) : null}
                </>
              ) : null}
              {preview !== undefined ? (
                <ul
                  aria-label={gt("Topic message preview")}
                  className="max-h-44 space-y-2 overflow-y-auto rounded-md bg-muted/55 p-2"
                >
                  {preview.map((message) => (
                    <li key={message.id} className="min-w-0 text-xs">
                      <span className="font-semibold">
                        {message.role === "bot" ? dotName : <T>You</T>}
                      </span>
                      <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-muted-foreground">
                        {message.text || message.outgoingFile?.name || message.images?.[0]?.name}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {error ? (
                <p role="alert" className="text-xs text-destructive">
                  {error === "invalid" && !supportsDiscovery ? (
                    <T>Use a message link from the connected Slack direct message.</T>
                  ) : (
                    <T>This topic is unavailable. Try again.</T>
                  )}
                </p>
              ) : null}
              <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-md px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
                  onClick={back}
                >
                  <T>Back</T>
                </button>
                {!supportsDiscovery || preview !== undefined ? (
                  <button
                    type="submit"
                    disabled={busy || !link.trim()}
                    className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {busy ? (
                      <T>Loading…</T>
                    ) : preview === undefined ? (
                      <T>Preview topic</T>
                    ) : (
                      <T>Confirm import</T>
                    )}
                  </button>
                ) : null}
              </div>
            </form>
          ) : step === "create" ? (
            <form
              className="space-y-2 px-1 pb-1"
              onSubmit={(event) => {
                event.preventDefault();
                submitCreate();
              }}
            >
              {uncertainCreation ? (
                <p role="alert" className="text-xs text-destructive">
                  <T>
                    We could not confirm topic creation. Check your topics before sending again.
                  </T>
                </p>
              ) : null}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">
                  <T>Topic title</T>
                </span>
                <input
                  required
                  maxLength={160}
                  readOnly={busy || uncertainCreation}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setError(undefined);
                  }}
                  className="w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">
                  <T>First message</T>
                </span>
                <textarea
                  required
                  maxLength={4000}
                  rows={3}
                  readOnly={busy || uncertainCreation}
                  value={firstMessage}
                  onChange={(event) => {
                    setFirstMessage(event.target.value);
                    setError(undefined);
                  }}
                  className="w-full min-w-0 resize-y rounded-md border border-input bg-background px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                />
              </label>
              {error ? (
                <p role="alert" className="text-xs text-destructive">
                  {error === "invalid" ? (
                    <T>Check the topic title and message length.</T>
                  ) : (
                    <T>This topic is unavailable. Try again.</T>
                  )}
                </p>
              ) : null}
              <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={back}
                  className="rounded-md px-2 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
                >
                  <T>Back</T>
                </button>
                <button
                  type="submit"
                  disabled={busy || uncertainCreation || !title.trim() || !firstMessage.trim()}
                  className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {busy ? <T>Loading…</T> : <T>Create and send</T>}
                </button>
              </div>
            </form>
          ) : (
            <>
              <ul className="max-h-52 space-y-0.5 overflow-y-auto">
                {threads.map((thread) => {
                  const selected = thread.id === current;
                  return (
                    <li key={thread.id}>
                      <button
                        type="button"
                        aria-current={selected ? "true" : undefined}
                        className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-start text-sm text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none aria-[current=true]:bg-accent aria-[current=true]:font-semibold"
                        onClick={() => {
                          choose(thread.id);
                          setPopupOpen(false);
                        }}
                      >
                        <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                        {thread.unread && !selected ? (
                          <span
                            role="img"
                            aria-label={gt("Unread")}
                            className="size-2 shrink-0 rounded-full bg-success"
                          />
                        ) : null}
                        {selected ? (
                          <CheckIcon aria-hidden="true" className="size-4 shrink-0" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="grid grid-cols-2 gap-1 border-t border-border pt-1">
                <button
                  type="button"
                  disabled={!supportsCreation}
                  onClick={() => setStep("create")}
                  className="flex items-center justify-center gap-2 rounded-md px-2 py-2 text-xs font-medium text-primary hover:bg-accent disabled:text-muted-foreground disabled:opacity-60"
                >
                  <PlusIcon aria-hidden="true" className="size-3.5" />
                  <T>New topic</T>
                </button>
                <button
                  type="button"
                  className="flex w-full items-center justify-center gap-2 rounded-md px-2 py-2 text-xs font-medium text-primary hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                  onClick={() => {
                    setStep("import");
                    if (supportsDiscovery) loadCandidates();
                  }}
                >
                  <LinkIcon aria-hidden="true" className="size-3.5" />
                  <T>Import existing topic</T>
                </button>
              </div>
            </>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
