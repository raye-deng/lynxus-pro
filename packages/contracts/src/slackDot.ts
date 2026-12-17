import * as Schema from "effect/Schema";

export const SLACK_DOT_MAX_FILE_MIB = 5;
export const SLACK_DOT_MAX_FILE_BYTES = SLACK_DOT_MAX_FILE_MIB * 1024 * 1024;
export const SlackDotOutgoingFile = Schema.Struct({
  name: Schema.String,
  base64: Schema.String,
});
export type SlackDotOutgoingFile = typeof SlackDotOutgoingFile.Type;

export const SlackDotInput = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("list"),
    previewReplies: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({
    action: Schema.Literal("authorize"),
    clientId: Schema.String,
    team: Schema.String,
    channel: Schema.String,
    dot: Schema.String,
    allowPairedDevices: Schema.Boolean,
    includeMedia: Schema.optionalKey(Schema.Boolean),
    allowFileUpload: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({ action: Schema.Literal("disconnect") }),
  Schema.Struct({ action: Schema.Literal("cancel-authorization") }),
  Schema.Struct({
    action: Schema.Literal("read"),
    threadId: Schema.String,
    seenReplyAt: Schema.optionalKey(Schema.Number),
  }),
  Schema.Struct({
    action: Schema.Literal("discover-topics"),
    cursor: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    action: Schema.Literal("create-topic"),
    title: Schema.String,
    text: Schema.String,
    requestId: Schema.String,
    draftScope: Schema.String,
  }),
  Schema.Struct({
    action: Schema.Literal("preview-topic"),
    link: Schema.String,
  }),
  Schema.Struct({
    action: Schema.Literal("import-topic"),
    link: Schema.String,
  }),
  Schema.Struct({
    action: Schema.Literal("attachment"),
    threadId: Schema.String,
    fileId: Schema.String,
    size: Schema.optionalKey(Schema.Literals(["thumbnail", "large"])),
  }),
  Schema.Struct({
    action: Schema.Literal("send"),
    threadId: Schema.String,
    requestId: Schema.String,
    draftScope: Schema.optionalKey(Schema.String),
    text: Schema.String,
    file: Schema.optionalKey(SlackDotOutgoingFile),
  }),
]);
export type SlackDotInput = typeof SlackDotInput.Type;

export const SlackDotImage = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});
export type SlackDotImage = typeof SlackDotImage.Type;

export const SlackDotMessage = Schema.Struct({
  id: Schema.String,
  role: Schema.Literals(["user", "bot"]),
  text: Schema.String,
  at: Schema.Number,
  status: Schema.Literals(["accepted", "uncertain", "reply"]),
  images: Schema.optionalKey(Schema.Array(SlackDotImage)),
  outgoingFile: Schema.optionalKey(SlackDotImage),
});
export type SlackDotMessage = typeof SlackDotMessage.Type;

export const SlackDotThread = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  updatedAt: Schema.Number,
  unread: Schema.optionalKey(Schema.Boolean),
  latestReplyAt: Schema.optionalKey(Schema.Number),
});
export type SlackDotThread = typeof SlackDotThread.Type;

export const SlackDotImportCandidate = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  updatedAt: Schema.Number,
  link: Schema.String,
});

export const SlackDotResult = Schema.Struct({
  status: Schema.Literals([
    "ready",
    "unconfigured",
    "denied",
    "disconnected",
    "uncertain",
    "unavailable",
    "invalid",
  ]),
  authorization: Schema.optionalKey(Schema.Literals(["authorizing", "failed", "ready"])),
  authorizationUrl: Schema.optionalKey(Schema.String),
  fixedThreadId: Schema.optionalKey(Schema.String),
  supportsTopics: Schema.optionalKey(Schema.Boolean),
  supportsTopicDiscovery: Schema.optionalKey(Schema.Boolean),
  supportsTopicCreation: Schema.optionalKey(Schema.Boolean),
  importCandidates: Schema.optionalKey(Schema.Array(SlackDotImportCandidate)),
  importNextCursor: Schema.optionalKey(Schema.String),
  createdThreadId: Schema.optionalKey(Schema.String),
  importedThreadId: Schema.optionalKey(Schema.String),
  draftScope: Schema.optionalKey(Schema.String),
  canUploadFile: Schema.optionalKey(Schema.Boolean),
  avatarUrl: Schema.optionalKey(Schema.String),
  latestReplyAt: Schema.optionalKey(Schema.Number),
  imageData: Schema.optionalKey(Schema.String),
  threads: Schema.Array(SlackDotThread),
  messages: Schema.Array(SlackDotMessage),
});
export type SlackDotResult = typeof SlackDotResult.Type;
