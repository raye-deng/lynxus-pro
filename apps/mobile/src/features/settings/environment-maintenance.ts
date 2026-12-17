import {
  AuthEnvironmentMaintainScope,
  sessionGrantsScope,
  type AuthSessionState,
  type ExecutionEnvironmentCapabilities,
  type ServerProvider,
} from "@lynxus-pro/contracts";
import {
  cliReleaseChannelOf,
  cliReleaseIndexPageUrl,
  newestCliReleaseVersion,
} from "@lynxus-pro/shared/cliRelease";
import { compareSemverVersions } from "@lynxus-pro/shared/semver";
import { msg } from "gt-react-native";
import * as Schema from "effect/Schema";

import { m } from "../../i18n/messages";

export function canMaintainEnvironment(session: AuthSessionState | null, connected: boolean) {
  return (
    connected &&
    session?.authenticated === true &&
    sessionGrantsScope(session, AuthEnvironmentMaintainScope)
  );
}

const releaseBaseUrl = process.env.EXPO_PUBLIC_LYNXUS_PRO_RELEASE_BASE_URL?.trim();

export function supportsEnvironmentUpdate(
  capabilities: Pick<ExecutionEnvironmentCapabilities, "serverSelfUpdate" | "desktopAppUpdate">,
) {
  return (
    Boolean(releaseBaseUrl) &&
    capabilities.serverSelfUpdate !== undefined &&
    (capabilities.serverSelfUpdate !== "desktop-managed" || capabilities.desktopAppUpdate === true)
  );
}

export function canUpdateEnvironmentProvider(provider: ServerProvider) {
  const compatibility = provider.compatibilityAdvisory?.latestVersionStatus;
  return (
    provider.installed &&
    provider.availability !== "unavailable" &&
    provider.versionAdvisory?.status === "behind_latest" &&
    provider.versionAdvisory.canUpdate &&
    provider.versionAdvisory.latestVersion !== null &&
    compatibility !== "broken" &&
    compatibility !== "unsupported" &&
    provider.updateState?.status !== "running" &&
    provider.updateState?.status !== "queued"
  );
}

const Release = Schema.Struct({
  tag_name: Schema.String,
  draft: Schema.optionalKey(Schema.Boolean),
});
const decodeRelease = Schema.decodeUnknownSync(Release);
const decodeReleases = Schema.decodeUnknownSync(Schema.Array(Release));

async function fetchReleases(url: string, accept: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, headers: { Accept: accept } });
  if (!response.ok) {
    throw new Error(
      m(msg("Could not check releases ({status}). Try again.", { status: response.status })),
    );
  }
  return response;
}

export async function findEnvironmentUpdate(
  currentVersion: string,
  signal: AbortSignal,
  source = releaseBaseUrl,
) {
  if (!source) return null;
  const releasesUrl = source.replace(/\/+$/, "") + "/releases";
  const channel = cliReleaseChannelOf(currentVersion);
  let version: string | undefined;
  if (channel === "stable") {
    const response = await fetchReleases(`${releasesUrl}/latest`, "application/json", signal);
    version = newestCliReleaseVersion([decodeRelease(await response.json())], channel);
  }
  for (let page = 1; page <= 10 && version === undefined; page++) {
    const response = await fetchReleases(
      cliReleaseIndexPageUrl(source, page),
      "application/json",
      signal,
    );
    const releases = decodeReleases(await response.json());
    version = newestCliReleaseVersion(releases, channel);
    if (releases.length < 100) break;
  }

  if (version === undefined)
    throw new Error(m(msg("No {channel} release was found.", { channel })));
  return compareSemverVersions(version, currentVersion) > 0 ? version : null;
}
