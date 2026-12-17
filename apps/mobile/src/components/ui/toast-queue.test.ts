import { expect, it } from "vite-plus/test";
import { createToastQueue } from "./toast-queue";

it("shows notices in order and advances after dismissal", () => {
  const queue = createToastQueue();
  queue.register(1, "Saved", false);
  queue.register(2, "Failed", false);
  expect(queue.getSnapshot()).toEqual({ id: 1, position: 1, total: 2 });
  queue.remove(1);
  expect(queue.getSnapshot()).toEqual({ id: 2, position: 2, total: 2 });
  queue.remove(2);
  queue.register(3, "Next", false);
  expect(queue.getSnapshot()).toEqual({ id: 3, position: 1, total: 1 });
});

it("merges identical informational notices but retains separate actions", () => {
  const queue = createToastQueue();
  queue.register(1, "Saved", false);
  const removeDuplicate = queue.register(2, "Saved", false);
  removeDuplicate();
  expect(queue.getSnapshot().total).toBe(1);
  queue.register(3, "Undo", true);
  queue.register(4, "Undo", true);
  queue.remove(1);
  expect(queue.getSnapshot()).toEqual({ id: 3, position: 2, total: 3 });
  queue.remove(3);
  expect(queue.getSnapshot().id).toBe(4);
});
