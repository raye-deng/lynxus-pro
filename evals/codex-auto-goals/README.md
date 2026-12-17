# Codex automatic goals

Checks whether a model offered mock native goal tools reads the current goal before
creating one for an execution request, including when a task tracker records the work
or an earlier goal is complete, and leaves questions, planning, blocked work and paused
goals alone. The tools do not start real work.

Set `OPENAI_API_KEY` as described in the [eval guide](../README.md) and use the
same model for both arms. Each sample makes up to three small Responses API calls.

```sh
pnpm codex-auto-goals --model <id> --out runs/goals-before --baseline
pnpm codex-auto-goals --model <id> --out runs/goals-after
```

The baseline omits the automatic-goal instructions and should fail the execution
case. Use `--case multi-step-execution --samples 1` for a quick setup check.
