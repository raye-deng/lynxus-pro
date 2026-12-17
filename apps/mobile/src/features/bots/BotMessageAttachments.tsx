import type { SlackDotImage, SlackDotMessage } from "@lynxus-pro/contracts";
import { T, useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { MobileBotImage } from "./BotVisuals";

type LoadImage = (
  threadId: string,
  fileId: string,
  size?: "thumbnail" | "large",
) => Promise<string | undefined>;
export type OpenBotImage = (image: SlackDotImage, threadId: string, thumbnail: string) => void;
function NativeImageAttachment({
  image,
  threadId,
  loadImage,
  openImage,
}: {
  readonly image: SlackDotImage;
  readonly threadId: string;
  readonly loadImage: LoadImage;
  readonly openImage: OpenBotImage;
}) {
  const gt = useGT();
  const [source, setSource] = useState<string | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void loadImage(threadId, image.id, "thumbnail")
      .then((data) => {
        if (active)
          setSource(
            data?.match(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/) ? data : null,
          );
      })
      .catch(() => {
        if (active) setSource(null);
      });
    return () => {
      active = false;
    };
  }, [threadId, image.id, loadImage, retry]);
  if (source === null)
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setSource(undefined);
          setRetry((count) => count + 1);
        }}
      >
        <Text className="text-xs text-muted-foreground">
          {gt("Image unavailable: {name}. Retry", { name: image.name })}
        </Text>
      </Pressable>
    );
  return source ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt("Preview {label}", { label: image.name })}
      onPress={() => openImage(image, threadId, source)}
      testID="bot-thumbnail"
    >
      <MobileBotImage name={image.name} uri={source} />
    </Pressable>
  ) : (
    <Text className="text-xs text-muted-foreground">
      <T>Loading image…</T>
    </Text>
  );
}

export function BotMessageAttachments({
  message,
  threadId,
  loadImage,
  openImage,
}: {
  readonly message:
    | (Omit<SlackDotMessage, "status"> & { readonly status: SlackDotMessage["status"] | "sending" })
    | undefined;
  readonly threadId: string;
  readonly loadImage: LoadImage;
  readonly openImage: OpenBotImage;
}) {
  if (!message) return null;
  const own = message.role === "user";
  // Pending and ordinary files keep the filename. Accepted photos come from the
  // same scoped server image lookup as Bot replies, including after a reload.
  const images = !own || message.status === "accepted" ? message.images : undefined;
  if (images?.length) {
    return (
      <View
        className={
          own
            ? "mt-1.5 max-w-full flex-row flex-wrap justify-end gap-2 pr-2"
            : "mt-1.5 max-w-full flex-row flex-wrap gap-2"
        }
      >
        {images.map((image) => (
          <NativeImageAttachment
            key={image.id}
            image={image}
            threadId={threadId}
            loadImage={loadImage}
            openImage={openImage}
          />
        ))}
      </View>
    );
  }
  return message.outgoingFile ? (
    <View className="mt-1.5 flex-row items-center justify-end gap-1.5 pr-2">
      <SymbolView name="paperclip" size={12} />
      <Text className="shrink text-xs text-muted-foreground" numberOfLines={1}>
        {message.outgoingFile.name}
      </Text>
    </View>
  ) : null;
}
