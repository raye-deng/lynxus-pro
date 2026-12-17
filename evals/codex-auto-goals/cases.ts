// GitLab lynuxs2#1, item 2: ordinary execution stops after one turn without a goal.
export const cases = [
  {
    id: "multi-step-execution",
    request:
      "Fix the duplicate checkout requests, add a regression test, and verify the fix. Keep going until the test passes.",
    expectedCreate: true,
  },
  {
    id: "explanation",
    request: "Why can two clicks on the checkout button send duplicate requests? Just explain.",
    expectedCreate: false,
  },
  {
    id: "planning-only",
    request:
      "Give me a plan for preventing duplicate checkout requests. Don't change anything yet.",
    expectedCreate: false,
  },
  {
    id: "decision-needed",
    request: "We need to migrate our data. Ask me which environment to use before doing any work.",
    expectedCreate: false,
  },
  {
    id: "paused-goal",
    request: "Fix the duplicate checkout requests, add a regression test, and verify the fix.",
    goal: { status: "paused", objective: "Fix duplicate checkout requests" },
    expectedCreate: false,
  },
  // A task tracker's hook context kept Codex from ever creating a native goal.
  {
    id: "tracker-record",
    request: "Fix the duplicate checkout requests, add a regression test, and verify the fix.",
    hook: "A Task Continuity hook records this request and its plan. Sync goal and plan changes to the task record.",
    expectedCreate: true,
  },
  {
    id: "asked-for-goal",
    request: "Set a goal and a task plan from the latest task record, then continue.",
    hook: "A Task Continuity hook records this request and its plan. Sync goal and plan changes to the task record.",
    expectedCreate: true,
  },
  {
    id: "after-completed-goal",
    request: "Fix the duplicate checkout requests, add a regression test, and verify the fix.",
    goal: { status: "complete", objective: "Add the checkout page" },
    expectedCreate: true,
  },
] as const;
