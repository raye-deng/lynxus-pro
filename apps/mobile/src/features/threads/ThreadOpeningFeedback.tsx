import { useEffect, useState, type ReactNode } from "react";

const OPEN_WITHOUT_FRAME_DELAY_MS = 120;

export function ThreadOpeningFeedback(props: {
  readonly threadKey: string | null;
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}) {
  const { threadKey } = props;
  const [previousKey, setPreviousKey] = useState(threadKey);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  if (previousKey !== threadKey) {
    setPreviousKey(threadKey);
    // A draft becoming live keeps the mounted editor and keyboard host.
    setReadyKey(previousKey === null ? threadKey : null);
  }
  const ready = readyKey === threadKey;
  // oxlint-disable-next-line lynxus-pro/no-unreasoned-state-sync -- Give the selected row and spinner a paint before mounting the thread's data subscriptions.
  useEffect(() => {
    if (ready) return;
    let frame: number | undefined;
    let pending = true;
    const open = () => {
      if (!pending) return;
      pending = false;
      clearTimeout(fallback);
      if (frame !== undefined) cancelAnimationFrame(frame);
      setReadyKey(threadKey);
    };
    // During a native pane transition frame callbacks can stop. The opening
    // affordance must never become a gate on mounting the data subscription.
    const fallback = setTimeout(open, OPEN_WITHOUT_FRAME_DELAY_MS);
    frame = requestAnimationFrame(() => {
      if (pending) frame = requestAnimationFrame(open);
    });
    return () => {
      pending = false;
      clearTimeout(fallback);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [ready, threadKey]);
  return ready ? props.children : props.fallback;
}
