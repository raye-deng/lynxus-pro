import * as ThreadUndo from "@lynxus-pro/client-runtime/state/thread-undo";
import { useSyncExternalStore } from "react";

type UndoNotice = {
  readonly action: "Settled" | "Snoozed" | "Unpinned";
  readonly claim: ReturnType<typeof ThreadUndo.begin>;
  readonly undo: () => Promise<void>;
};

let notice: UndoNotice | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
let remainingMs = 8_320;
let visibleUntil: number | null = null;

export function setThreadUndoNoticeVisible(visible: boolean) {
  if (visibleUntil !== null) remainingMs = Math.max(0, visibleUntil - Date.now());
  clearTimeout(expiry);
  visibleUntil = visible && notice !== null ? Date.now() + remainingMs : null;
  if (visibleUntil !== null) expiry = setTimeout(dismissThreadUndoNotice, remainingMs);
}

function notify() {
  for (const listener of listeners) listener();
}

export function readThreadUndoNotice() {
  return notice;
}

export function dismissThreadUndoNotice() {
  const previous = notice;
  notice = null;
  visibleUntil = null;
  clearTimeout(expiry);
  previous?.claim.finish();
  notify();
}

ThreadUndo.subscribe(() => {
  if (notice !== null && !notice.claim.isCurrent()) dismissThreadUndoNotice();
});

export function showThreadUndoNotice(options: UndoNotice) {
  if (!options.claim.isCurrent()) return;
  dismissThreadUndoNotice();
  notice = {
    ...options,
    undo: async () => {
      if (notice?.claim !== options.claim || !options.claim.isCurrent()) return;
      dismissThreadUndoNotice();
      await options.undo();
    },
  };
  remainingMs = 8_320;
  notify();
}

export function useThreadUndoNotice() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, readThreadUndoNotice);
}
