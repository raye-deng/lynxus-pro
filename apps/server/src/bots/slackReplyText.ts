const MAX_BLOCKS = 100;
const MAX_ELEMENTS = 1_200;
const MAX_TEXT = 12_000;
const asObject = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

function escapeText(s: string) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Project Slack's presentation blocks into the existing cross-client mrkdwn subset.
 * Never interpret blocks as actions; unsupported blocks fall back to Slack's own text.
 */
export function slackReplyText(message: Record<string, unknown>): string | undefined {
  const fallback = typeof message.text === "string" ? message.text.slice(0, MAX_TEXT) : undefined;
  if (!Array.isArray(message.blocks) || message.blocks.length > MAX_BLOCKS) return fallback;
  let budget = MAX_ELEMENTS;

  function renderInline(elements: unknown, literal = false): string | null {
    if (!Array.isArray(elements) || (budget -= elements.length) < 0) return null;
    const pieces: string[] = [];
    for (const value of elements) {
      const item = asObject(value);
      if (item.type === "text" && typeof item.text === "string") {
        const text = escapeText(item.text.slice(0, MAX_TEXT));
        const style = asObject(item.style);
        if (literal || !text.trim()) pieces.push(text);
        else if (style.code === true && !/[\x60\n]/.test(text)) pieces.push("\x60" + text + "\x60");
        else if (style.bold === true) pieces.push("*" + text + "*");
        else if (style.italic === true) pieces.push("_" + text + "_");
        else if (style.strike === true) pieces.push("~" + text + "~");
        else pieces.push(text);
      } else if (item.type === "link" && typeof item.url === "string") {
        const url = item.url;
        const label = typeof item.text === "string" ? item.text : url;
        if (
          literal ||
          /[\s<>|\\\u0000-\u001f\u007f]/.test(url) ||
          !/^(?:https?:\/\/|mailto:)/i.test(url)
        )
          pieces.push(escapeText(label));
        else pieces.push("<" + escapeText(url) + "|" + escapeText(label) + ">");
      } else if (
        item.type === "emoji" &&
        typeof item.name === "string" &&
        /^[\w+-]+$/.test(item.name)
      ) {
        pieces.push(":" + item.name + ":");
      } else if (
        item.type === "user" &&
        typeof item.user_id === "string" &&
        /^[A-Z0-9]+$/.test(item.user_id)
      ) {
        pieces.push("@" + item.user_id);
      } else if (
        item.type === "channel" &&
        typeof item.channel_id === "string" &&
        /^[A-Z0-9]+$/.test(item.channel_id)
      ) {
        pieces.push("#" + item.channel_id);
      } else {
        return null;
      }
    }
    return pieces.join("");
  }

  function renderRich(elements: unknown): string | null {
    if (!Array.isArray(elements) || (budget -= elements.length) < 0) return null;
    const pieces: string[] = [];
    for (const value of elements) {
      const item = asObject(value);
      if (item.type === "rich_text_list") {
        if (!Array.isArray(item.elements) || (budget -= item.elements.length) < 0) return null;
        const offset =
          typeof item.offset === "number" && Number.isInteger(item.offset)
            ? Math.max(0, Math.min(item.offset, 100_000))
            : 0;
        const indent =
          typeof item.indent === "number" && Number.isInteger(item.indent)
            ? Math.min(6, Math.max(0, item.indent))
            : 0;
        const lines: string[] = [];
        for (const [i, value] of item.elements.entries()) {
          const row = asObject(value);
          if (row.type !== "rich_text_section") return null;
          const text = renderInline(row.elements);
          if (text === null) return null;
          const content = text.trim().replaceAll(/\r?\n/g, " ");
          if (content)
            lines.push(
              "  ".repeat(indent) +
                (item.style === "ordered" ? offset + i + 1 + ". " : "- ") +
                content,
            );
        }
        pieces.push(lines.join("\n"));
      } else if (item.type === "rich_text_preformatted") {
        const text = renderInline(item.elements, true);
        if (text === null) return null;
        // Choose a delimiter that cannot end inside the user's code.
        const longest = Math.max(
          2,
          ...Array.from(text.matchAll(/\x60+/g), (value) => value[0].length),
        );
        const fence = "\x60".repeat(longest + 1);
        pieces.push(fence + "\n" + text + (text.endsWith("\n") ? "" : "\n") + fence);
      } else if (item.type === "rich_text_section" || item.type === "rich_text_quote") {
        const text = renderInline(item.elements);
        if (text === null) return null;
        const body = text.trim();
        pieces.push(
          item.type === "rich_text_quote"
            ? body
                .split("\n")
                .map((line) => "> " + line)
                .join("\n")
            : body,
        );
      } else {
        return null;
      }
    }
    return pieces.filter(Boolean).join("\n\n");
  }

  function renderTextObject(value: unknown): string | null {
    const obj = asObject(value);
    if (typeof obj.text !== "string" || (obj.type !== "mrkdwn" && obj.type !== "plain_text"))
      return null;
    return obj.type === "plain_text"
      ? escapeText(obj.text.slice(0, MAX_TEXT))
      : obj.text.slice(0, MAX_TEXT);
  }

  const blocks: string[] = [];
  for (const value of message.blocks) {
    const block = asObject(value);
    let content: string | null = null;
    switch (block.type) {
      case "rich_text":
        content = renderRich(block.elements);
        break;
      case "markdown":
        content = typeof block.text === "string" ? block.text.slice(0, MAX_TEXT) : null;
        break;
      case "header": {
        const text = renderTextObject(block.text);
        content = text === null ? null : "### " + text;
        break;
      }
      case "section":
      case "context": {
        const source = block.type === "section" ? block.fields : block.elements;
        const fields = Array.isArray(source) ? source : [];
        if ((budget -= fields.length) < 0) return fallback;
        const parts = block.text === undefined ? [] : [renderTextObject(block.text)];
        parts.push(...fields.map(renderTextObject));
        if (parts.some((part) => part === null)) return fallback;
        content = parts.filter(Boolean).join(block.type === "context" ? " · " : "\n");
        break;
      }
      // File objects already follow the separate attachment path. There is no
      // executable or remote-embedding block in this text projection.
      case "divider":
        continue;
    }
    if (content === null) return fallback;
    if (content.trim()) blocks.push(content);
  }
  // Do not truncate through an opening/closing delimiter; retain the same bounded fallback.
  const result = blocks.join("\n\n");
  if (!result.trim() || result.length > MAX_TEXT) return fallback;

  // Slack supplies both structured blocks and notification text. Some
  // projections keep only a link's label in blocks. Preserve missing authored
  // Slack links from the fallback without replacing structured lists and code.
  function explicitLinks(source: string) {
    const links = new Map<string, string>();
    let fence = 0;
    for (const match of source.matchAll(
      /`+|<((?:https?:\/\/|mailto:)[^<>|\s\\]+)(?:\|[^<>\n]*)?>|(?<!!)\[[^\]\n]+\]\(((?:https?:\/\/|mailto:)[^<>\s)\\]+)\)/gi,
    )) {
      if (match[0].startsWith("`")) {
        const count = match[0].length;
        fence = !fence ? count : count === fence || (fence >= 3 && count > fence) ? 0 : fence;
      } else if (!fence) {
        const href = match[1] ?? match[2];
        if (!href) continue;
        const key = href.replace(/&(amp|lt|gt);/g, (entity) =>
          entity === "&amp;" ? "&" : entity === "&lt;" ? "<" : ">",
        );
        if (!links.has(key)) links.set(key, match[0]);
      }
    }
    return links;
  }
  if (!fallback || (!fallback.includes("<") && !fallback.includes("]("))) return result;
  const embedded = explicitLinks(result);
  const missing = [...explicitLinks(fallback)]
    .filter(([href]) => !embedded.has(href))
    .map(([, link]) => link);
  const complete = [result, ...missing].join("\n\n");
  return complete.length <= MAX_TEXT ? complete : fallback;
}
