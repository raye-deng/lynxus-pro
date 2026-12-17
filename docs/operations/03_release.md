# Internal releases

Use the [GitLab package pipeline](../../ci/main-packages.md) for the macOS and Android artifacts. The iOS job uses the organization’s configured distribution channel. These packages are available to authorized team members. This repository has no public download site, hosted preview deployment, npm publication, AUR publication or release announcements.

The optional GitHub release workflow is manual and limited to private repositories. It does not supply the CLI mirror. Do not use a public package registry or an upstream release as a fallback.

## CLI mirror

For CLI installs, server updates and SSH provisioning, set `LYNXUS_PRO_RELEASE_BASE_URL` to the organization's release mirror. The device performing the download needs the setting. A managed update source takes precedence. The mobile client uses `EXPO_PUBLIC_LYNXUS_PRO_RELEASE_BASE_URL` at build time.

- For each version serve `/v<version>/SHA256SUMS` and the corresponding platform archive under the mirror base path. Keep the existing `t3-<version>-<platform>-<arch>` archive naming convention. The executable inside is `lynxus-pro` or `lynxus-pro.exe`.
- Serve `/releases/latest` as a JSON object with `tag_name` and `/releases?per_page=100&page=N` as a newest-first JSON array of release records. An explicit version bypasses discovery.
- Publish and verify archives before distributing clients that request them. Without a mirror, install a matching version on the target host ahead of time. GitLab desktop packages alone do not serve this API.

## Optional internal links

Set `VITE_LYNXUS_PRO_DESKTOP_DOWNLOAD_URL` and `VITE_LYNXUS_PRO_MOBILE_DOWNLOAD_URL` to internal HTTPS download pages. Set `LYNXUS_PRO_REPOSITORY_URL` to a credential-free HTTPS clone URL for source-assisted triage. Set `LYNXUS_PRO_MODEL_MANIFEST_URL` only for a managed replacement for the bundled catalog.

Leave hosted services unset for direct pairing and native links. For an internal hosted client, set `VITE_HOSTED_APP_URL` in that web build and `LYNXUS_PRO_HOSTED_APP_URL` on the server. Treat the hosted origin as trusted with pairing hosts and shared link contents. Keep secrets out of all build-time public values.

## Packaging constraints

Keep the Node version pinned exactly for standalone executable builds. Preserve the old SQLite fixture in `scripts/fixtures/desktop-launch` to check forward migrations. Never test against a live profile.
