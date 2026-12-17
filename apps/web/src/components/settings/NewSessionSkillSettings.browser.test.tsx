import "~/index.css";
import { EnvironmentId, ProjectId, ProviderInstanceId } from "@lynxus-pro/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

const rpc = vi.hoisted(() => ({ list: vi.fn(), write: vi.fn() }));
vi.mock(import("../../state/server"), async (original) => ({
  ...(await original()),
  serverEnvironment: { listNewSessionSkills: "list", setNewSessionSkills: "write" } as never,
}));
vi.mock(
  import("../../state/use-atom-command"),
  () =>
    ({
      useAtomCommand: (command: "list" | "write") => rpc[command],
    }) as never,
);
vi.mock(import("../../state/session"), async (original) => ({
  ...(await original()),
  useEnvironmentScope: () => true,
}));
vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironmentProviders: () => new Map(),
}));
import { render } from "../../../test/render";
import { NewSessionSkillSettingsButton } from "./NewSessionSkillSettings";

const environmentId = EnvironmentId.make("host-a");
const instanceId = ProviderInstanceId.make("codex-a");
const key = "a".repeat(64);
const editable = "b".repeat(64);

it.each([
  { projectId: null, title: "Global skills for new sessions" },
  { projectId: ProjectId.make("project-a"), title: "Project skills for new sessions" },
])("saves the selected scope only: $title", async ({ projectId, title }) => {
  rpc.list.mockReset();
  rpc.write.mockReset();
  let enabled = true;
  rpc.list.mockImplementation(async () => ({
    _tag: "Success",
    value: {
      status: "ready",
      panel: {
        scopeKey: key,
        driver: "codex",
        revision: enabled ? 2 : 3,
        rows: [
          { id: editable, label: "Formatter", enabled, editable: true },
          { id: "c".repeat(64), label: "Managed skill", enabled: true, editable: false },
        ],
      },
    },
  }));
  rpc.write.mockImplementation(async () => {
    enabled = false;
    return { _tag: "Success", value: { status: "saved" } };
  });
  await using _screen = await render(
    <NewSessionSkillSettingsButton
      environmentId={environmentId}
      projectId={projectId}
      instanceId={instanceId}
    />,
  );
  await page.getByRole("button", { name: "New-session skills" }).click();
  await expect.element(page.getByRole("heading", { name: title })).toBeInTheDocument();
  await expect.element(page.getByRole("checkbox", { name: "Managed skill" })).toBeDisabled();
  await page.getByRole("checkbox", { name: "Formatter" }).click();
  await page.getByRole("button", { name: "Save skill defaults" }).click();
  await expect.element(page.getByText("Saved for new sessions.")).toBeInTheDocument();
  expect(rpc.write).toHaveBeenCalledWith({
    environmentId,
    input: {
      projectId,
      instanceId,
      scopeKey: key,
      expectedRevision: 2,
      changes: [{ id: editable, enabled: false }],
    },
  });
});
