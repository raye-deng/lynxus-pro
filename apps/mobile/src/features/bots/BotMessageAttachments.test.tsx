// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { BotMessageAttachments } from "./BotMessageAttachments";

vi.mock("react-native", () => ({
  View: ({ children, className }: { children: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
  Pressable: ({
    children,
    accessibilityLabel,
    onPress,
  }: {
    children: ReactNode;
    accessibilityLabel?: string;
    onPress?: () => void;
  }) => (
    <button aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("../../components/ui/AppSymbol", () => ({ SymbolView: () => null }));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("./BotVisuals", () => ({
  MobileBotImage: ({ uri, name }: { uri: string; name: string }) => <img src={uri} alt={name} />,
}));

it("uses the same thumbnail and lightbox action for sent and received photos; keeps pending files as names", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  const thumbnail = "data:image/png;base64,iVBORw0KGgo=";
  const loadImage = vi.fn(async () => thumbnail);
  const openImage = vi.fn();
  const photo = { id: "FSENTPHOTO", name: "Screenshot.png" };
  const common = { threadId: "same-thread", loadImage, openImage };
  const pending = {
    id: "outgoing-id",
    text: "",
    at: 123,
    role: "user",
    status: "uncertain",
    outgoingFile: photo,
    images: [photo],
  } as const;
  await act(() => root.render(<BotMessageAttachments {...common} message={pending} />));
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toBe(photo.name);
  expect(loadImage).not.toHaveBeenCalled();

  await act(() =>
    root.render(<BotMessageAttachments {...common} message={{ ...pending, status: "accepted" }} />),
  );
  expect(host.firstElementChild?.className).toContain("justify-end");
  expect(host.querySelector("img")?.getAttribute("src")).toBe(thumbnail);
  expect(loadImage).toHaveBeenCalledWith("same-thread", photo.id, "thumbnail");
  host.querySelector("button")?.click();
  expect(openImage).toHaveBeenLastCalledWith(photo, "same-thread", thumbnail);

  await act(() =>
    root.render(
      <BotMessageAttachments
        {...common}
        message={{ id: "reply", text: "", at: 124, role: "bot", status: "reply", images: [photo] }}
      />,
    ),
  );
  expect(host.firstElementChild?.className).not.toContain("justify-end");
  expect(host.querySelector("img")?.getAttribute("src")).toBe(thumbnail);

  await act(() =>
    root.render(
      <BotMessageAttachments
        {...common}
        message={{
          id: "document",
          text: "",
          at: 125,
          role: "user",
          status: "accepted",
          outgoingFile: { id: "FDOCUMENT", name: "Report.pdf" },
        }}
      />,
    ),
  );
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toBe("Report.pdf");
});
