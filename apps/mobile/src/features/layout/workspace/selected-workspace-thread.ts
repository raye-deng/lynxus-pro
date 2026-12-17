import { EnvironmentId, ThreadId } from "@lynxus-pro/contracts";
import { scopedThreadKey } from "../../../lib/scopedEntities";

type Route = { readonly name: string; readonly params?: object };

export function selectedWorkspaceThreadKey(state: {
  readonly index: number;
  readonly routes: readonly Route[];
}) {
  const params = state.routes
    .slice(0, state.index + 1)
    .findLast((route) => route.name.startsWith("Thread"))?.params;
  if (
    !params ||
    !("environmentId" in params) ||
    !("threadId" in params) ||
    typeof params.environmentId !== "string" ||
    typeof params.threadId !== "string"
  )
    return null;
  try {
    return scopedThreadKey(
      EnvironmentId.make(params.environmentId),
      ThreadId.make(params.threadId),
    );
  } catch {
    return null;
  }
}
