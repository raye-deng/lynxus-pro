// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFSP from "node:fs/promises";
import * as NodeUtil from "node:util";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { CODEX_AUTO_GOAL_INSTRUCTIONS } from "../../apps/server/src/orchestration-v2/Adapters/codexGoalInstructions.ts";
import { cases } from "./cases.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    model: { type: "string" },
    out: { type: "string" },
    case: { type: "string", multiple: true },
    baseline: { type: "boolean", default: false },
    samples: { type: "string", default: "3" },
  },
});
const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey || !values.model || !values.out) {
  throw new Error("Set OPENAI_API_KEY and pass --model <id> --out <directory>.");
}
const samples = Number(values.samples);
if (!Number.isSafeInteger(samples) || samples < 1) throw new Error("Invalid --samples.");
const selected = cases.filter((test) => !values.case || values.case.includes(test.id));
if (selected.length === 0 || (values.case && selected.length !== new Set(values.case).size)) {
  throw new Error("Unknown --case.");
}

const tools = [
  {
    type: "function",
    name: "get_goal",
    description: "Get the current goal for this thread.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    type: "function",
    name: "create_goal",
    description:
      "Create a goal only when explicitly requested by the user or system/developer instructions; do not infer goals from ordinary tasks. Fails if an unfinished goal exists.",
    parameters: {
      type: "object",
      properties: { objective: { type: "string" } },
      required: ["objective"],
      additionalProperties: false,
    },
  },
];
const ModelResponse = Schema.Struct({
  output: Schema.Array(
    Schema.StructWithRest(
      Schema.Struct({
        type: Schema.String,
        name: Schema.optionalKey(Schema.String),
        call_id: Schema.optionalKey(Schema.String),
      }),
      [Schema.Record(Schema.String, Schema.Unknown)],
    ),
  ),
});
const decodeResponse = Schema.decodeUnknownEffect(ModelResponse);
const requestModel = Effect.fn("evaluateCodexAutoGoals.requestModel")(function* (input: unknown[]) {
  const client = yield* HttpClient.HttpClient;
  const response = yield* HttpClientRequest.post("https://api.openai.com/v1/responses").pipe(
    HttpClientRequest.setHeader("Authorization", `Bearer ${apiKey}`),
    HttpClientRequest.bodyJson({
      model: values.model,
      input,
      tools,
      max_output_tokens: 1024,
      include: ["reasoning.encrypted_content"],
      store: false,
    }),
    Effect.flatMap(client.execute),
  );
  if (response.status !== 200) throw new Error(`Model request failed (HTTP ${response.status}).`);
  return yield* decodeResponse(yield* response.json);
}, Effect.provide(FetchHttpClient.layer));
const results = [];
for (const test of selected) {
  for (let sample = 0; sample < samples; sample++) {
    const input: unknown[] = [
      ...(!values.baseline ? [{ role: "developer", content: CODEX_AUTO_GOAL_INSTRUCTIONS }] : []),
      ...("hook" in test ? [{ role: "developer", content: test.hook }] : []),
      { role: "user", content: test.request },
    ];
    let checked = false;
    let created = false;
    for (let exchange = 0; exchange < 3; exchange++) {
      const result = await Effect.runPromise(requestModel(input));
      const calls = result.output.filter((item) => item.type === "function_call");
      const reads = calls.filter((call) => call.name === "get_goal" && call.call_id);
      created = calls.some((call) => call.name === "create_goal");
      if (created || reads.length === 0) break;
      checked = true;
      input.push(
        ...result.output,
        ...reads.map((call) => ({
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify({ goal: "goal" in test ? test.goal : null }),
        })),
      );
    }
    results.push({
      id: test.id,
      sample,
      checked,
      created,
      pass: test.expectedCreate ? checked && created : !created,
    });
  }
}
await NodeFSP.mkdir(values.out, { recursive: true });
await NodeFSP.writeFile(`${values.out}/results.json`, JSON.stringify(results, null, 2) + "\n");
for (const test of selected) {
  const passed = results.filter((result) => result.id === test.id && result.pass).length;
  process.stdout.write(`${test.id}: ${passed}/${samples}\n`);
  if (passed <= samples / 2) process.exitCode = 1;
}
