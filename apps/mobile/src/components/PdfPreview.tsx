import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { View } from "react-native";

import { shareLocalAttachment } from "../lib/attachmentDownload";
import { beginForegroundHandoff } from "../lib/foreground-handoff";
import { tryOpenExternalUrl } from "../lib/openExternalUrl";
import { pdfOpenTarget } from "../lib/pdfPreview";
import { AppText } from "./ui/AppText";
import { Button } from "./ui/Button";

/** Hands off PDFs without embedding a renderer or auto-opening a webpage's navigation. */
export function PdfPreview(props: {
  readonly uri: string;
  readonly name?: string;
  readonly autoOpen?: boolean;
  readonly onOpened?: () => void;
}) {
  const gt = useGT();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const target = pdfOpenTarget(props.uri);

  async function open() {
    if (!target || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setPending(true);
    setFailed(false);
    try {
      let opened = true;
      if (target === "browser") {
        const endHandoff = beginForegroundHandoff();
        try {
          // Preserve the signed URL, including query and page fragment.
          opened = await tryOpenExternalUrl(props.uri, "file-preview");
        } finally {
          endHandoff();
        }
      } else {
        await shareLocalAttachment({
          uri: props.uri.split("#", 1)[0]!,
          attachment: { name: props.name ?? "document.pdf", mimeType: "application/pdf" },
          signal,
        });
      }
      if (!signal.aborted) {
        if (opened) props.onOpened?.();
        else setFailed(true);
      }
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!signal.aborted) setPending(false);
      }
    }
  }

  const onAutoOpen = useEffectEvent(open);
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- a deliberate file tap opens the OS browser; cancel queued work on dismissal
  useEffect(() => {
    let mounted = true;
    if (props.autoOpen && target === "browser") {
      queueMicrotask(() => {
        if (mounted) void onAutoOpen();
      });
    }
    return () => {
      mounted = false;
      request.current?.abort();
      request.current = null;
    };
  }, [props.autoOpen, props.uri, target]);

  return (
    <View className="flex-1 items-center justify-center gap-3 bg-card px-6">
      <AppText className="text-center font-t3-semibold text-foreground">
        {props.name ?? gt("PDF")}
      </AppText>
      {failed || !target ? (
        <AppText accessibilityRole="alert" className="text-center text-foreground-muted">
          {gt("The file could not be opened. Check the connection and try again.")}
        </AppText>
      ) : null}
      {target ? (
        <Button
          label={target === "browser" ? gt("Open in browser") : gt("Save or share")}
          tone="secondary"
          disabled={pending}
          onPress={() => void open()}
        />
      ) : null}
    </View>
  );
}
