import { useState, type ReactNode, type RefObject } from "react";
import { Platform, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useGT } from "gt-react-native";
import {
  COMPOSER_BOTTOM_GUTTER,
  ComposerPillSurface,
  useCompactComposerEditor,
  useComposerChrome,
  useComposerTextStyle,
} from "../../components/ComposerSurface";
import { ComposerEditor, type ComposerEditorHandle } from "../../components/ComposerEditor";
import { ComposerActionButton } from "../../components/ComposerToolbar";
import { useUniwindTheme } from "../../lib/useUniwindTheme";
import { useComposerTextRole } from "../settings/appearance/useScaledTextRole";
import { ComposerAttachmentButton } from "../threads/ComposerAttachmentButton";

export function BotComposerDock({
  draft,
  readOnly,
  pickerDisabled,
  canSubmit,
  editor,
  bottomInset,
  accessory,
  onHeightChange,
  onChangeDraft,
  onPickMedia,
  onPickFiles,
  onPasteImages,
  onPasteImagesPending,
  onSubmit,
}: {
  readonly draft: string;
  readonly readOnly: boolean;
  readonly pickerDisabled: boolean;
  readonly canSubmit: boolean;
  readonly editor: RefObject<ComposerEditorHandle | null>;
  readonly bottomInset: number;
  readonly accessory?: ReactNode;
  readonly onHeightChange: (height: number) => void;
  readonly onChangeDraft: (value: string) => void;
  readonly onPickMedia: () => Promise<void>;
  readonly onPickFiles: () => Promise<void>;
  readonly onPasteImages: (uris: ReadonlyArray<string>) => void;
  readonly onPasteImagesPending: (delta: number) => void;
  readonly onSubmit: () => void;
}) {
  const gt = useGT();
  const chrome = useComposerChrome();
  const bodyText = useComposerTextRole();
  const textStyle = useComposerTextStyle(bodyText);
  const panelColor = useUniwindTheme()["--color-composer-panel"];
  const [focused, setFocused] = useState(false);
  const compact = useCompactComposerEditor(bodyText, draft, Platform.OS === "ios" && focused);
  const sendLabel = gt("Send message");

  return (
    <KeyboardStickyView
      testID="bot-keyboard-dock"
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
      offset={{ closed: 0, opened: bottomInset }}
    >
      <View
        className="px-3"
        onLayout={(event) => onHeightChange(event.nativeEvent.layout.height)}
        style={{
          paddingTop: COMPOSER_BOTTOM_GUTTER,
          paddingBottom: bottomInset + COMPOSER_BOTTOM_GUTTER,
          backgroundColor: panelColor,
        }}
      >
        <View className="w-full self-center" style={{ maxWidth: 690 }}>
          {accessory}
          <ComposerPillSurface
            borderRadius={chrome.borderRadius}
            paddingVertical={chrome.paddingVertical}
          >
            <View className="flex-row items-end" onLayout={compact.onRowLayout}>
              <ComposerAttachmentButton
                size={chrome.controlSize}
                disabled={pickerDisabled}
                supportsFiles
                onPickMedia={onPickMedia}
                onPickFiles={onPickFiles}
              />
              <Animated.View
                className="min-w-0 flex-1"
                onLayout={compact.onEditorLayout}
                style={compact.containerStyle}
              />
              <Animated.View style={compact.editorStyle}>
                <ComposerEditor
                  ref={editor}
                  multiline
                  value={draft}
                  readOnly={readOnly}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onChangeText={onChangeDraft}
                  onPasteImages={onPasteImages}
                  onPasteImagesPending={onPasteImagesPending}
                  onSubmit={() => {
                    if (canSubmit) onSubmit();
                  }}
                  placeholder={gt("Message")}
                  submitTitle={sendLabel}
                  textStyle={textStyle}
                  {...compact.editorProps}
                />
              </Animated.View>
              <ComposerActionButton
                size={chrome.controlSize}
                accessibilityLabel={sendLabel}
                icon="arrow.up"
                variant="primary"
                disabled={!canSubmit}
                onPress={onSubmit}
              />
            </View>
          </ComposerPillSurface>
        </View>
      </View>
    </KeyboardStickyView>
  );
}
