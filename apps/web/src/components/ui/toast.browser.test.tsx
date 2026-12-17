import "~/index.css";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";
import { AnchoredToastProvider, ToastProvider, toastManager } from "./toast";

describe("toastManager", () => {
  it("shows a toast added before any provider mounted", async () => {
    toastManager.add({ type: "info", title: "Raised before the first render" });

    await using _screen = await render(<ToastProvider>{null}</ToastProvider>);

    await expect.element(page.getByText("Raised before the first render")).toBeVisible();
    await expect
      .element(page.getByRole("region", { name: "Notifications" }))
      .toHaveAttribute("data-position", "top-center");
  });

  it("exposes one Notifications landmark when both toast providers mount", async () => {
    await using _screen = await render(
      <ToastProvider>
        <AnchoredToastProvider>{null}</AnchoredToastProvider>
      </ToastProvider>,
    );

    const notifications = page.getByRole("region", { name: "Notifications" });
    await expect.element(notifications.first()).toBeInTheDocument();
    expect(
      notifications.elements(),
      "only the corner toast viewport should be a Notifications landmark",
    ).toHaveLength(1);
    await expect.element(notifications).toHaveAttribute("data-slot", "toast-viewport");

    const anchoredViewport = document.querySelector("[data-slot=toast-viewport-anchored]");
    expect(anchoredViewport).toHaveAttribute("aria-live", "polite");
  });

  it("keeps a completion toast action interactive over the desktop titlebar drag strip", async () => {
    const openThread = vi.fn();
    await using screen = await render(
      <ToastProvider timeout={0}>
        <div data-testid="desktop-drag-strip" className="drag-region fixed inset-x-0 top-0 h-14" />
      </ToastProvider>,
    );
    await act(async () => {
      toastManager.add({
        type: "success",
        title: "Thread completed",
        description: "Completed session",
        actionProps: { children: "Open thread", onClick: openThread },
      });
    });
    const action = page.getByRole("button", { name: "Open thread" });
    await expect.element(action).toBeVisible();
    const actionRect = action.element().getBoundingClientRect();
    const titlebar = screen.getByTestId("desktop-drag-strip").element();
    expect(actionRect.top + actionRect.height / 2).toBeLessThan(
      titlebar.getBoundingClientRect().bottom,
    );
    const card = action.element().closest(".lynxus-system-toast")!;
    expect(getComputedStyle(card).getPropertyValue("-webkit-app-region")).toBe("no-drag");
    await action.click();
    expect(openThread).toHaveBeenCalledOnce();
  });
});
