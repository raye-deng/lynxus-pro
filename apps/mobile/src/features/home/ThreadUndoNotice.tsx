import { useState } from "react";
import { useGT } from "gt-react-native";
import { Toast } from "../../components/ui/Toast";
import {
  dismissThreadUndoNotice,
  readThreadUndoNotice,
  useThreadUndoNotice,
  setThreadUndoNoticeVisible,
} from "./thread-undo-notice";

export function ThreadUndoNotice(props: { readonly visible: boolean }) {
  const gt = useGT();
  const notice = useThreadUndoNotice();
  // Replacing a notice must also cancel the native gesture tracking the old one.
  const [instance, setInstance] = useState({ notice, key: 0 });
  if (instance.notice !== notice) setInstance({ notice, key: instance.key + 1 });
  if (!props.visible || notice === null) return null;
  return (
    <Toast
      key={instance.key}
      onVisibleChange={setThreadUndoNoticeVisible}
      message={
        notice.action === "Settled"
          ? gt("Settled thread")
          : notice.action === "Snoozed"
            ? gt("Snoozed thread")
            : gt("Unpinned thread")
      }
      action={{
        label: gt("Undo"),
        onPress: () => {
          void notice.undo();
        },
      }}
      dismissMode="swipe"
      onDismiss={() => {
        // A newer action can replace the notice while the swipe is animating out.
        if (readThreadUndoNotice() === notice) dismissThreadUndoNotice();
      }}
    />
  );
}
