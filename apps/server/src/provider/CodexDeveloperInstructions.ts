import type { AgentFeedbackMode } from "@lynxus-pro/contracts";
import type { V2TurnStartParams__AdditionalContextEntry } from "effect-codex-app-server/schema";
import {
  buildRuntimeInstructions,
  hostInstructionEntries,
  TASK_EXECUTION_INSTRUCTIONS,
} from "@lynxus-pro/provider-core/server/runtimeInstructions";

import {
  LYNXUS_PRO_BROWSER_TOOL_INSTRUCTIONS,
  LYNXUS_PRO_DEVICE_TOOL_INSTRUCTIONS,
  LYNXUS_PRO_ORCHESTRATION_SECTIONS,
} from "@lynxus-pro/provider-core/server/orchestrationInstructions";

/** Codex silently truncates additionalContext values over 1,000 tokens, counted as UTF-8 bytes / 4. */
export const CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES = 4_000;

export interface LynxusProToolAvailability {
  readonly browser: boolean;
  readonly device: boolean;
}

const normalizeAvailability = (
  availability: boolean | LynxusProToolAvailability,
): LynxusProToolAvailability =>
  typeof availability === "boolean" ? { browser: availability, device: false } : availability;

/** Instructions for unavailable tools would steer the model away from its remaining automation. */
const toolInstructions = (availability: boolean | LynxusProToolAvailability): string => {
  const tools = normalizeAvailability(availability);
  return [
    tools.browser ? LYNXUS_PRO_BROWSER_TOOL_INSTRUCTIONS : "",
    tools.device ? LYNXUS_PRO_DEVICE_TOOL_INSTRUCTIONS : "",
  ]
    .filter(Boolean)
    .join("\n\n");
};

export interface CodexRuntimeInfo {
  readonly agentFeedback?: AgentFeedbackMode;
  readonly model: string;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
}

/** Keep this outside collaboration mode; model-catalog mode text overrides client developer_instructions. */
export function buildCodexAdditionalContext(
  runtime: CodexRuntimeInfo,
  toolsAvailable: boolean | LynxusProToolAvailability = true,
  hasT3Mcp = true,
): Record<string, V2TurnStartParams__AdditionalContextEntry> {
  const taskContext = {
    t3_code_task_execution: { kind: "application" as const, value: TASK_EXECUTION_INSTRUCTIONS },
    ...Object.fromEntries(
      hostInstructionEntries().map((value, index) => [
        `t3_code_user_host_${index + 1}`,
        { kind: "application" as const, value },
      ]),
    ),
  };
  if (!hasT3Mcp) return taskContext;
  const tools = toolInstructions(toolsAvailable);
  // Split values to fit per-entry caps; number keys because Codex emits them in key order.
  return {
    ...Object.fromEntries(
      LYNXUS_PRO_ORCHESTRATION_SECTIONS.map((section, index) => [
        `lynxus_pro_orchestration_${String(index + 1).padStart(2, "0")}`,
        { kind: "application" as const, value: section },
      ]),
    ),
    lynxus_pro_runtime: {
      kind: "application",
      value: buildRuntimeInstructions({ harness: "Codex", ...runtime, taskExecution: false }),
    },
    ...taskContext,
    ...(tools ? { lynxus_pro_tools: { kind: "application", value: tools } } : {}),
  };
}
