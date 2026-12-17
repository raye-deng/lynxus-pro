import { assert, it } from "@effect/vitest";
import { ProjectId, ProviderInstanceId, ThreadId } from "@lynxus-pro/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Defaults from "./NewSessionSkillDefaults.ts";
import * as Sqlite from "./Sqlite.ts";

const runtime = Defaults.layer.pipe(Layer.provideMerge(Sqlite.layerMemory));
const instanceId = ProviderInstanceId.make("codex-1");
const driver = "codex" as const;
const projectId = ProjectId.make("project-1");
const old = { threadId: ThreadId.make("old"), instanceId, projectId, driver };
const before = { ...old, threadId: ThreadId.make("before") };
const after = { ...old, threadId: ThreadId.make("after") };

it.effect("uses the creation snapshot, never newer defaults on an old or reopened session", () =>
  Effect.gen(function* () {
    const store = yield* Defaults.NewSessionSkillDefaults;
    const global = { instanceId, projectId: null, driver };
    const project = { instanceId, projectId, driver };
    assert.isTrue(yield* store.write(global, 0, ["global-a"]));
    assert.isTrue(yield* store.write(project, 0, [".agents/skills/project-a/SKILL.md"]));
    yield* store.capture(before);
    assert.isTrue(yield* store.write(global, 1, ["global-b"]));
    assert.isTrue(yield* store.write(project, 1, []));
    yield* store.capture(after);
    // Retries cannot move a snapshot forward to a later preference revision.
    yield* store.capture(before);
    assert.isNull(yield* store.snapshot(old));
    assert.isNull(yield* store.snapshot({ ...after, driver: "claudeAgent" }));
    assert.deepEqual(yield* store.snapshot(before), {
      globalDenied: ["global-a"],
      projectDenied: [".agents/skills/project-a/SKILL.md"],
    });
    assert.deepEqual(yield* store.snapshot(after), {
      globalDenied: ["global-b"],
      projectDenied: [],
    });
    assert.isNull(
      yield* store.snapshot({ ...after, instanceId: ProviderInstanceId.make("other") }),
    );
    assert.isNull(yield* store.snapshot({ ...after, projectId: ProjectId.make("other") }));
    assert.isFalse(yield* store.write(global, 1, ["stale"]));
    assert.deepEqual(yield* store.read(global), { revision: 2, deniedKeys: ["global-b"] });
  }).pipe(Effect.provide(runtime)),
);
