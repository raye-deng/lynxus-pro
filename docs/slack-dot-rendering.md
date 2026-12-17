# Lynxus Pro × Slack × Dot: message format v1

The Slack DM thread carries messages, not tool calls, authorization or agent runtime state.
Lynxus Pro reads Slack Block Kit structures when available and falls back to the message text.
The same display rules apply on Desktop and mobile.

## Authoring profile

- Use paragraphs separated by a blank line. Put each list item on a separate line.
- Use simple `- ` or `• ` bullets or numbered items. Avoid tables made of spaces.
- Use a fenced block for multi-line literals and a single backtick pair for inline code.
- Use labeled HTTPS links. No raw HTML, inline images from arbitrary URLs, JavaScript, forms or executable instructions.
- Send pictures as attachments. For Slack publishers that can send blocks, prefer typed
  `rich_text_list`, `rich_text_preformatted`, or `section` / `markdown`, plus a complete plain-text fallback.
- A historical message that only contains a flattened string can lose information. The receiver
  recovers explicit bullet separators and narrowly recognized padded identifier rows; it does
  not infer arbitrary code or prose line breaks.

## Local tools are separate

If Lynxus Pro is itself the host for an OpenAI Responses API integration, it can register
explicit function schemas and handle actual function-call events out of band. A connected
MCP app can similarly advertise selected operations through its authenticated connection.
Neither option treats text, JSON or files posted in Slack as executable tool calls.

Publish specific task-oriented tools, pin execution to the intended environment and project,
validate arguments and return only the necessary data. For example, start with listing project
sessions or reading build status. Existing authorization belongs to its original host and is
not a credential that the Slack bridge can inherit. User-owned project guidance can be
configured separately; hidden prompts, environment secrets and an unrestricted shell are not
part of this message format.
