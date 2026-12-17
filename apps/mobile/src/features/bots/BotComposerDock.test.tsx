import { act, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { BotComposerDock } from "./BotComposerDock";
import type { ComposerEditorHandle } from "../../components/ComposerEditor";

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children: ReactNode }) => <div>{children}</div> },
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardStickyView: ({
    offset,
    children,
  }: {
    offset: { closed: number; opened: number };
    children: ReactNode;
  }) => (
    <div data-closed={offset.closed} data-opened={offset.opened}>
      {children}
    </div>
  ),
}));
vi.mock("../../components/ComposerSurface", () => ({
  COMPOSER_BOTTOM_GUTTER: 6,
  useComposerChrome: () => ({ borderRadius: 27, paddingVertical: 2, controlSize: "regular" }),
  useComposerTextStyle: () => ({ fontSize: 16, lineHeight: 21, color: "#111" }),
  useCompactComposerEditor: (_text: unknown, draft: string) => ({
    editorProps: { singleLineCentered: !draft.includes("\n") },
  }),
  ComposerPillSurface: ({
    children,
    borderRadius,
  }: {
    children: ReactNode;
    borderRadius: number;
  }) => <div data-pill={borderRadius}>{children}</div>,
}));
vi.mock("../../components/ComposerEditor", () => ({
  ComposerEditor: ({
    singleLineCentered,
    value,
    onPasteImages,
    onPasteImagesPending,
  }: {
    singleLineCentered: boolean;
    value: string;
    onPasteImages: (uris: ReadonlyArray<string>) => void;
    onPasteImagesPending: (delta: number) => void;
  }) => (
    <div
      data-single-line={singleLineCentered}
      onPaste={() => {
        onPasteImagesPending(1);
        onPasteImages(["file:///cache/screenshot.png"]);
        onPasteImagesPending(-1);
      }}
    >
      {value}
    </div>
  ),
}));
vi.mock("../../components/ComposerToolbar", () => ({
  ComposerActionButton: ({ onPress, disabled }: { onPress: () => void; disabled: boolean }) => (
    <button disabled={disabled} onClick={onPress}>
      Send
    </button>
  ),
}));
vi.mock("../threads/ComposerAttachmentButton", () => ({
  ComposerAttachmentButton: ({
    supportsFiles,
    onPickFiles,
  }: {
    supportsFiles: boolean;
    onPickFiles: () => Promise<void>;
  }) => (
    <button disabled={!supportsFiles} onClick={() => void onPickFiles()}>
      Choose file
    </button>
  ),
}));
vi.mock("../settings/appearance/useScaledTextRole", () => ({
  useComposerTextRole: () => ({ fontSize: 16, lineHeight: 21 }),
}));
vi.mock("../../lib/useUniwindTheme", () => ({
  useUniwindTheme: () => ({ "--color-composer-panel": "#fff" }),
}));

it("uses the compact Session pill, native keyboard inset and an always-available file picker", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  const onPickFiles = vi.fn(async () => {});
  const onSubmit = vi.fn();
  const onPasteImages = vi.fn();
  const onPasteImagesPending = vi.fn();
  function Fixture({ hasFile = false, draft = "" }: { hasFile?: boolean; draft?: string }) {
    const editor = useRef<ComposerEditorHandle>(null);
    return (
      <BotComposerDock
        draft={draft}
        readOnly={false}
        pickerDisabled={false}
        canSubmit={hasFile}
        editor={editor}
        bottomInset={18}
        onHeightChange={() => {}}
        onChangeDraft={() => {}}
        onPickMedia={async () => {}}
        onPickFiles={onPickFiles}
        onPasteImages={onPasteImages}
        onPasteImagesPending={onPasteImagesPending}
        onSubmit={onSubmit}
      />
    );
  }
  await act(() => root.render(<Fixture />));
  expect(host.querySelector('[data-pill="27"] [data-single-line="true"]')).not.toBeNull();
  expect(host.querySelector('[data-closed="0"][data-opened="18"]')).not.toBeNull();
  host.querySelector("button")?.click();
  expect(onPickFiles).toHaveBeenCalledOnce();
  host.querySelector("[data-single-line]")?.dispatchEvent(new Event("paste", { bubbles: true }));
  expect(onPasteImages).toHaveBeenCalledWith(["file:///cache/screenshot.png"]);
  expect(onPasteImagesPending.mock.calls).toEqual([[1], [-1]]);
  expect(onSubmit).not.toHaveBeenCalled();
  await act(() => root.render(<Fixture draft={"first\nsecond"} hasFile />));
  expect(host.querySelector('[data-single-line="false"]')).not.toBeNull();
  host.querySelector<HTMLButtonElement>("button:last-child")?.click();
  expect(onSubmit).toHaveBeenCalledOnce();
});
