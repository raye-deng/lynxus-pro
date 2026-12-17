import { expect, it, vi } from "vite-plus/test";
import { startOpeningEnvironmentThread } from "../../../state/threads";
import { useSelectWorkspaceDetail } from "./useSelectWorkspaceDetail";

const navigation = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@react-navigation/native", () => ({ useNavigation: () => navigation }));
vi.mock("../adaptive-workspace-context", () => ({ useAdaptiveWorkspaceLayout: () => ({}) }));
vi.mock("../../../state/threads", () => ({ startOpeningEnvironmentThread: vi.fn() }));

it("dispatches Android thread selection without preloading detail in the tap handler", () => {
  const detail = { name: "Thread", params: { environmentId: "env", threadId: "A" } } as const;
  useSelectWorkspaceDetail()(detail);
  expect(navigation.dispatch).toHaveBeenCalledWith({
    type: "SELECT_WORKSPACE_DETAIL",
    payload: { detail },
  });
  expect(startOpeningEnvironmentThread).not.toHaveBeenCalled();
});
