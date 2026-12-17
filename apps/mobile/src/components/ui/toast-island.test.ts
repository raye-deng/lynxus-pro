import { expect, it } from "vite-plus/test";
import { toastIslandGeometry } from "./toast-island";

it("expands horizontally before growing down from the fixed top", () => {
  expect(toastIslandGeometry(0, 320, 100)).toEqual({ width: 126, height: 37, radius: 18.5 });
  expect(toastIslandGeometry(0.45, 320, 100)).toEqual({ width: 320, height: 37, radius: 18.5 });
  const middle = toastIslandGeometry(0.7, 320, 100);
  expect(middle.width).toBe(320);
  expect(middle.height).toBeGreaterThan(37);
  expect(middle.height).toBeLessThan(100);
  expect(toastIslandGeometry(1, 320, 100)).toEqual({ width: 320, height: 100, radius: 32 });
});

it("keeps the compact island inside a narrow viewport", () => {
  expect(toastIslandGeometry(0, 100, 28)).toEqual({ width: 100, height: 28, radius: 18.5 });
});
