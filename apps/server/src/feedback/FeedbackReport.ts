import { AgentFeedbackKind, AgentFeedbackTrace } from "@lynxus-pro/contracts";
import { resolveT3McpToolId } from "@lynxus-pro/shared/t3McpToolPresentation";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

// Code points, as the scrubber caps them, so a valid input stays a valid report after redaction.
const FeedbackText = Schema.String.check(Schema.isMaxCodePoints(300));

/** Turns the outline of a requested report covers at least. */
export const FEEDBACK_TRACE_TURNS = 5;

const reportFields = {
  kind: AgentFeedbackKind,
  subject: Schema.String.annotate({
    description: "T3 tool name, `lynxus-pro` command, or `general`.",
  }),
  expected: FeedbackText,
  actual: FeedbackText,
  workaround: FeedbackText.annotate({ description: "What you did instead, or empty." }),
  // Annotate before the default: an annotation after it never reaches the JSON schema.
  userRequested: Schema.Boolean.annotate({ description: "The user asked for this report." }).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(false)),
  ),
};

export const FeedbackInput = Schema.Struct({
  ...reportFields,
  turns: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
    .annotate({
      description: "How many recent turns, counting this one, the problem spans.",
    })
    .pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
});

export const FeedbackTrace = AgentFeedbackTrace;
export type FeedbackTrace = AgentFeedbackTrace;

const storedFields = {
  id: Schema.String,
  threadId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  source: Schema.Literals(["mcp", "cli"]),
  sent: Schema.Boolean,
};

export const FeedbackReport = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace),
});

/** What `lynxus-pro_feedback` answers: the report, with only the size of what its trace attached. */
export const FeedbackSubmitResult = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace.mapFields(Struct.omit(["entries"]))),
});

export const FEEDBACK_AWAITING_APPROVAL_NOTE =
  "The user sees this report in a card and chooses there whether to send it and whether to include the conversation. Nothing is sent until they do, and you will not learn their choice. Do not wait for it or send it another way. Call again only if the user asks to change it; that shows a new card.";

/** What `lynxus-pro_feedback` answers for a requested report: shown to the user, not yet sent. */
export const FeedbackAwaitingApproval = Schema.Struct({
  status: Schema.Literal("awaiting_approval"),
  note: Schema.String,
});
export type FeedbackAwaitingApproval = typeof FeedbackAwaitingApproval.Type;

export const FEEDBACK_OFF_MESSAGE =
  "Agent feedback is off. Turn it on in Lynxus Pro under Settings > Labs, then try again.";

export class FeedbackOffError extends Schema.TaggedError<FeedbackOffError>()(
  "FeedbackOffError",
  {},
) {
  override get message() {
    return FEEDBACK_OFF_MESSAGE;
  }
}

export type FeedbackSource = "mcp" | "cli";

// Requested reports count when their card is shown, unprompted ones when stored.
export const MAX_REPORTS_PER_TURN = 3;
// Reports from no turn, such as `lynxus-pro feedback`, have no turn to count in.
export const MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR = 10;

export class FeedbackLimitError extends Schema.TaggedError<FeedbackLimitError>()(
  "FeedbackLimitError",
  { scope: Schema.Literals(["turn", "hour", "cards"]) },
) {
  override get message() {
    switch (this.scope) {
      case "turn":
        return `This turn already sent ${MAX_REPORTS_PER_TURN} agent feedback reports; nothing was sent.`;
      case "cards":
        return `This turn already showed the user ${MAX_REPORTS_PER_TURN} agent feedback reports to approve; nothing was shown.`;
      case "hour":
        return `This machine already sent ${MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR} agent feedback reports outside a turn in the last hour; nothing was sent.`;
    }
  }
}

export class FeedbackNotRequestedError extends Schema.TaggedError<FeedbackNotRequestedError>()(
  "FeedbackNotRequestedError",
  { source: Schema.Literals(["mcp", "cli"]) },
) {
  override get message() {
    return this.source === "cli"
      ? "Agent feedback is set to When I ask: ask your agent in a thread to send it, so you can approve what is sent."
      : "Agent feedback is set to When I ask: send a report only when the user asks for one.";
  }
}

export class FeedbackStorageError extends Schema.TaggedError<FeedbackStorageError>()(
  "FeedbackStorageError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Could not save agent feedback.";
  }
}

/** The MCP client label `lynxus-pro feedback` signs in with, so its reports count as `cli`. */
export const FEEDBACK_CLI_CLIENT_LABEL = "lynxus-pro feedback cli";

/** Listed `lynxus-pro` command paths a report may name. A CLI test keeps this in step with binCli. */
export const LYNXUS_PRO_CLI_COMMANDS: ReadonlyArray<string> = [
  "lynxus-pro",
  "lynxus-pro help",
  "lynxus-pro serve",
  "lynxus-pro app",
  "lynxus-pro pair",
  "lynxus-pro auth",
  "lynxus-pro auth connect-device",
  "lynxus-pro auth connect-device approve",
  "lynxus-pro auth connect-device list",
  "lynxus-pro auth connect-device revoke",
  "lynxus-pro auth pairing",
  "lynxus-pro auth pairing create",
  "lynxus-pro auth pairing list",
  "lynxus-pro auth pairing revoke",
  "lynxus-pro auth session",
  "lynxus-pro auth session issue",
  "lynxus-pro auth session list",
  "lynxus-pro auth session revoke",
  "lynxus-pro environment",
  "lynxus-pro environment link",
  "lynxus-pro environment list",
  "lynxus-pro environment unlink",
  "lynxus-pro browser",
  "lynxus-pro browser setup",
  "lynxus-pro project",
  "lynxus-pro project add",
  "lynxus-pro project remove",
  "lynxus-pro project rename",
  "lynxus-pro thread",
  "lynxus-pro thread list",
  "lynxus-pro thread start",
  "lynxus-pro thread send",
  "lynxus-pro thread show",
  "lynxus-pro feedback",
  "lynxus-pro feedback list",
  "lynxus-pro workflow",
  "lynxus-pro workflow start",
  "lynxus-pro workflow list",
  "lynxus-pro workflow show",
  "lynxus-pro workflow resume",
  "lynxus-pro workflow cancel",
  "lynxus-pro workflow signal",
  "lynxus-pro workflow withdraw",
  "lynxus-pro workflow questions",
  "lynxus-pro workflow hooks",
  "lynxus-pro workflow store",
  "lynxus-pro workflow store list",
  "lynxus-pro workflow store set",
  "lynxus-pro workflow store delete",
  "lynxus-pro up",
  "lynxus-pro status",
  "lynxus-pro service",
  "lynxus-pro service install",
  "lynxus-pro service restart",
  "lynxus-pro service uninstall",
  "lynxus-pro service status",
  "lynxus-pro service protect",
  "lynxus-pro update",
  "lynxus-pro install",
  "lynxus-pro uninstall",
  "lynxus-pro theme",
  "lynxus-pro theme set",
  "lynxus-pro theme clear",
  "lynxus-pro theme show",
  "lynxus-pro trace",
  "lynxus-pro trace summary",
  "lynxus-pro doctor",
  "lynxus-pro policy",
  "lynxus-pro policy show",
  "lynxus-pro policy check",
  "lynxus-pro policy templates",
  "lynxus-pro policy settings",
  "lynxus-pro triage",
  "lynxus-pro connect",
  "lynxus-pro connect link",
  "lynxus-pro connect login",
  "lynxus-pro connect logout",
  "lynxus-pro connect publish",
  "lynxus-pro connect status",
  "lynxus-pro connect unlink",
];

export type FeedbackInput = typeof FeedbackInput.Type;
export type FeedbackReport = typeof FeedbackReport.Type;

export const FEEDBACK_SUBJECT_MESSAGE =
  "Set subject to the exact T3 tool name, the lynxus-pro command, or `general`.";

// The shared resolver knows the presented tools; the prefix covers the rest, such as these.
// Codex also registers `lynxus-pro-code-direct` for T3 tools it keeps out of Code Mode.
const T3_PREFIX =
  /^(?:mcp__(?:t3[-_]?code|lynxus[-_]pro)(?:[-_]direct)?__|(?:t3[-_]?code|lynxus[-_]pro)(?:[-_]direct)?[.:/])/iu;

/** The bare name of a registered T3 tool however a provider prefixed it, else undefined. */
export const resolveT3ToolName = (name: string, toolNames: ReadonlyArray<string>) => {
  const tool = resolveT3McpToolId(name) ?? name.replace(T3_PREFIX, "");
  if (toolNames.includes(tool)) return tool;
  // OpenCode 2 prefixes tools with `lynxus-pro-code-<thread>_`, underscores and all: the longest name wins.
  if (!/^(?:t3-code|lynxus-pro)-/iu.test(name)) return undefined;
  return toolNames
    .filter((candidate) => name.endsWith(`_${candidate}`))
    .toSorted((a, b) => b.length - a.length)[0];
};

/** The stored subject, or undefined when the value names no T3 tool, `lynxus-pro` command, or `general`. */
export const resolveFeedbackSubject = (value: string, toolNames: ReadonlyArray<string>) => {
  const subject = value.trim();
  if (subject === "general" || LYNXUS_PRO_CLI_COMMANDS.includes(subject)) return subject;
  return resolveT3ToolName(subject, toolNames);
};
