import "~/index.css";
import { RegistryContext } from "@effect/atom-react";
import {
  AuthProvidersManageScope,
  EnvironmentId,
  type AuthSessionState,
} from "@lynxus-pro/contracts";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";
import { environmentSession } from "../../state/session";
import { PinnedBotSession } from "./PinnedBotSession";
import { botPresence } from "./botPresence";

const rpc = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock("@lynxus-pro/client-runtime/state/runtime", async (original) => ({
  ...(await original<typeof import("@lynxus-pro/client-runtime/state/runtime")>()),
  runAtomCommand: rpc.run,
}));
const pin = "[data-pinned-bot-session]";
const ready = { status: "ready", threads: [], messages: [], draftScope: "verified-grant" } as const;
const authorized = AsyncResult.success<AuthSessionState>({
  authenticated: true,
  auth: {
    policy: "remote-reachable",
    bootstrapMethods: [],
    sessionMethods: [],
    sessionCookieName: "test-session",
  },
  scopes: [AuthProvidersManageScope],
});

it("loads a previously authorized Bot as soon as the cold-start session scopes arrive", async () => {
  const registry = AtomRegistry.make();
  const session = Atom.make<AsyncResult.AsyncResult<AuthSessionState>>(AsyncResult.initial());
  using _session = vi.spyOn(environmentSession, "sessionStateAtom").mockReturnValue(session);
  rpc.run
    .mockReset()
    .mockImplementation(async () =>
      registry.get(session)._tag === "Success"
        ? { _tag: "Success", value: ready }
        : { _tag: "Failure" },
    );
  const environmentId = EnvironmentId.make("bot-cold-start");
  await using screen = await render(
    <RegistryContext.Provider value={registry}>
      <PinnedBotSession environmentId={environmentId} environmentLabel="Saved host" />
    </RegistryContext.Provider>,
  );
  expect(screen.container.querySelector(pin)).toBeNull();
  expect(rpc.run).not.toHaveBeenCalled();
  await act(async () => registry.set(session, authorized));
  await expect.element(screen.getByRole("button", { name: /小D.*Saved host/ })).toBeVisible();
  expect(rpc.run).toHaveBeenCalledTimes(1);
  expect(rpc.run.mock.calls[0]?.[2]).toEqual({
    environmentId,
    input: { action: "list", previewReplies: true },
  });
  await act(async () =>
    registry.set(session, AsyncResult.success({ ...authorized.value, scopes: [] })),
  );
  await vi.waitFor(() => {
    expect(screen.container.querySelector(pin)).toBeNull();
    expect(botPresence.snapshot().has(environmentId)).toBe(false);
  });
});

it("preserves the pin on a failed first request, but removes it on confirmed deauthorization", async () => {
  const registry = AtomRegistry.make();
  const session = Atom.make(authorized);
  using _session = vi.spyOn(environmentSession, "sessionStateAtom").mockReturnValue(session);
  const environmentId = EnvironmentId.make("bot-startup-cached");
  botPresence.observe(environmentId, ready);
  rpc.run
    .mockReset()
    .mockResolvedValueOnce({ _tag: "Failure" })
    .mockResolvedValue({
      _tag: "Success",
      value: { status: "unconfigured", threads: [], messages: [] },
    });
  const surface = (connected: boolean) => (
    <RegistryContext.Provider value={registry}>
      <PinnedBotSession environmentId={environmentId} connected={connected} />
    </RegistryContext.Provider>
  );
  await using screen = await render(surface(true));
  await act(async () => {
    await vi.waitFor(() => expect(rpc.run).toHaveBeenCalledTimes(1));
  });
  expect(screen.container.querySelector(pin)).not.toBeNull();
  expect(botPresence.snapshot().has(environmentId)).toBe(true);
  await screen.rerender(surface(false));
  await screen.rerender(surface(true));
  await vi.waitFor(() => {
    expect(rpc.run).toHaveBeenCalledTimes(2);
    expect(screen.container.querySelector(pin)).toBeNull();
    expect(botPresence.snapshot().has(environmentId)).toBe(false);
  });
});
