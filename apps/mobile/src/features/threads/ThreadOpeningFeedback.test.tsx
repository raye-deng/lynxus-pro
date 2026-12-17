import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { ThreadOpeningFeedback } from "./ThreadOpeningFeedback";

it("shows loading before mounting only the latest detail", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  vi.useFakeTimers();
  using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  const loaded = vi.fn();
  function Detail({ id }: { id: string }) {
    useEffect(() => {
      loaded(id);
    }, [id]);
    return <span>{id}</span>;
  }
  const select = (id: string | null) =>
    act(() =>
      root.render(
        <ThreadOpeningFeedback threadKey={id} fallback="Opening">
          <Detail id={id ?? "Draft"} />
        </ThreadOpeningFeedback>,
      ),
    );
  const frame = () => act(() => vi.advanceTimersToNextFrame());
  await select("A");
  expect(host.textContent).toBe("Opening");
  await frame();
  await select("B");
  await frame();
  expect(loaded).not.toHaveBeenCalled();
  await frame();
  expect(host.textContent).toBe("B");
  expect(loaded.mock.calls).toEqual([["B"]]);
  await select("C");
  expect(host.textContent).toBe("Opening");
  await frame();
  await select(null);
  await select("Created");
  expect(host.textContent).toBe("Created");
  await frame();
  expect(loaded.mock.calls).toEqual([["B"], ["Draft"], ["Created"]]);
  await select("D");
  await act(() => root.render(null));
  await act(() => vi.runAllTimers());
  expect(loaded).not.toHaveBeenCalledWith("D");
});

it("opens the latest thread even if the native pane never supplies an animation frame", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  using _globals = {
    [Symbol.dispose]: () => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  const select = (key: string) =>
    act(() =>
      root.render(
        <ThreadOpeningFeedback threadKey={key} fallback="Opening">
          <span>{key}</span>
        </ThreadOpeningFeedback>,
      ),
    );
  await select("A");
  await act(() => vi.advanceTimersByTime(100));
  await select("B");
  await act(() => vi.advanceTimersByTime(25));
  expect(host.textContent).toBe("Opening");
  await act(() => vi.advanceTimersByTime(120));
  expect(host.textContent).toBe("B");
});
