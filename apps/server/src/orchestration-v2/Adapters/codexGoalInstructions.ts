export const CODEX_AUTO_GOAL_INSTRUCTIONS = [
  "For a direct user request to execute a task with a concrete end state that needs multiple steps or turns, call the native create_goal tool early in this turn, if it is available. When the user asks for a goal, create one whatever the size of the task.",
  "Check get_goal first. Keep an unfinished goal in any state: do not replace or resume it on this instruction. A completed goal does not stop you creating the next one.",
  "Task trackers, task-continuity records and hooks, and plan or todo lists are not a native goal. Updating them does not replace create_goal; create the native goal and let them record it.",
  "Say a goal is set only after create_goal succeeds or get_goal shows it.",
  "Do not create a goal for a question, explanation, advice, planning-only request, delegated assignment, or work that needs the user to decide before you can proceed.",
  "Use only the user's requested scope. Continue independently where possible, stop when asked, and mark an active goal complete only after verifying the requested result.",
].join("\n");
