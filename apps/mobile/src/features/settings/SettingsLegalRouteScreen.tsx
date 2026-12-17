import { useGT } from "gt-react-native";
import { SettingsLegalDocumentRouteScreen } from "./components/SettingsLegalDocumentRouteScreen";
import { AppText } from "../../components/ui/AppText";
import { SettingsScreen } from "./components/SettingsScreen";
import { hasBrandedLegalSite, LEGAL_URL } from "./lib/legal-document-url";

export function SettingsLegalRouteScreen() {
  const gt = useGT();
  if (!hasBrandedLegalSite) {
    return (
      <SettingsScreen title={gt("Legal", { $context: "legal documents page title" })}>
        <AppText className="px-5 pt-4 text-sm text-foreground-muted">
          {gt(
            "Product analytics and automatic crash reporting are off. Your selected providers receive your requests. Open Source Licenses are available in Settings.",
          )}
        </AppText>
      </SettingsScreen>
    );
  }
  return (
    <SettingsLegalDocumentRouteScreen
      documentName={gt("Legal", { $context: "legal documents page title" })}
      documentUrl={LEGAL_URL}
    />
  );
}
