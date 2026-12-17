import { Fragment, memo } from "react";
import {
  parseSlackMessageBlocks,
  type SlackMessagePart,
} from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import { readLocalApi } from "../../localApi";
import { cn } from "../../lib/utils";

const styleClass = {
  bold: "font-semibold",
  italic: "italic",
  strike: "line-through",
};

function parts(value: SlackMessagePart[]) {
  return value.map(({ text, style, href }, i) => {
    if (style === "code")
      return (
        <code key={i} className="rounded bg-current/10 px-0.5 font-mono text-[0.9em]">
          {text}
        </code>
      );
    const className = style ? styleClass[style] : undefined;
    return href ? (
      <a
        key={i}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(className, "underline underline-offset-2")}
        onClick={(event) => {
          const shell = readLocalApi()?.shell;
          if (shell) {
            event.preventDefault();
            void shell.openExternal(href).catch(() => {});
          }
        }}
      >
        {text}
      </a>
    ) : (
      <span key={i} className={className}>
        {text}
      </span>
    );
  });
}

function lines(value: ReadonlyArray<SlackMessagePart[]>) {
  return value.map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {parts(line)}
    </Fragment>
  ));
}

export const SlackMessageText = memo(function SlackMessageText({
  text,
  own = false,
}: {
  text: string;
  own?: boolean;
}) {
  return (
    <div
      dir="auto"
      data-slack-message=""
      className={cn(
        "chat-markdown min-w-0 text-sm leading-[1.62] [overflow-wrap:anywhere]",
        own
          ? "user-message-markdown text-message-foreground"
          : "text-foreground/[calc(90%+var(--appearance-contrast-boost)/10)]",
      )}
    >
      {parseSlackMessageBlocks(text).map((block, i) => {
        switch (block.kind) {
          case "code":
            return (
              <pre
                key={i}
                dir="ltr"
                className="max-w-full overflow-x-auto whitespace-pre rounded-lg bg-current/8 px-3 py-2 font-mono text-[0.88em] leading-relaxed text-foreground"
              >
                <code>{block.text}</code>
              </pre>
            );
          case "heading":
            return (
              <p key={i} className="font-semibold">
                {parts(block.parts)}
              </p>
            );
          case "quote":
            return <blockquote key={i}>{lines(block.lines)}</blockquote>;
          case "list": {
            const Tag = block.ordered ? "ol" : "ul";
            return (
              <Tag key={i} start={block.ordered ? block.items[0]?.number : undefined}>
                {block.items.map((item, j) => (
                  <li key={j} value={item.number}>
                    {parts(item.parts)}
                  </li>
                ))}
              </Tag>
            );
          }
          case "paragraph":
            return <p key={i}>{lines(block.lines)}</p>;
        }
      })}
    </div>
  );
});
