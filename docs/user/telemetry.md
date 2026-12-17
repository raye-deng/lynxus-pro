# Privacy in Lynxus Pro

This fork disables product analytics and agent feedback delivery. Setting
`LYNXUS_PRO_TELEMETRY_ENABLED=true` or a PostHog endpoint cannot enable them.
No analytics installation identifier is created, no account owners are looked up,
and authentication does not attach hashed account or device identifiers for analytics.
The analytics code does not read Claude or Codex sign-in files or the T3 credential store.
Provider authentication still uses the provider's normal login flow when you use that provider.

Built-in T3 Connect relay trace export is disabled for this fork's server, desktop,
web, and mobile tracing layer, even if a build supplies an export URL or token.
Official, separately installed browser/mobile clients and the hosted T3 Connect
service are outside this fork's control. Do not assume their diagnostics are disabled.
Local CPU/memory monitoring and local diagnostic logs remain available.

Official desktop updates are disabled so an upstream binary cannot replace these
privacy protections. Install new desktop builds from a source you trust.

## Optional external services

Using a remote model provider still sends the requests needed for that provider.
T3 Connect, when explicitly configured and linked, still contacts its service for
account authentication and connectivity. This is not an offline or network-sandboxed app.

**Publish agent activity**, under **Settings > Sharing & access**, sends titles,
model names and activity identifiers to the configured relay for mobile notifications
when enabled. Leave it off if you do not want that information published.

Automatic mobile crash reporting and over-the-air updates are disabled. The server does not write provider protocol transcripts to diagnostic logs. Conversations, attachments, provider histories and local application logs can still contain sensitive information. Previously saved files are left in place. Review and redact diagnostic output before sharing it.

Thread and prompt links open the native app by default. If your administrator has configured an internal hosted app, opening one of its links can reveal the environment, thread identifier, pairing host or prompt to that service. Pairing credentials are kept in the URL fragment. Share links only with authorized recipients.

## Export diagnostics to your own receiver

Explicitly configured OpenTelemetry export remains available under
**Settings > Maintenance > Diagnostics > OpenTelemetry export**. Nothing is exported
there until you configure a receiver. Saved settings and `LYNXUS_PRO_OTLP_*` or standard
`OTEL_EXPORTER_OTLP_*` variables control your own receiver; review inherited shell
settings before enabling export. Traces and logs can contain private diagnostic data.
Set `LYNXUS_PRO_OTEL_SDK_DISABLED=true` to disable OpenTelemetry export entirely.
