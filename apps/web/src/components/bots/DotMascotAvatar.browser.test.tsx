import { expect, it, vi } from "vite-plus/test";
import { render } from "../../../test/render";
import { DotMascotAvatar } from "./DotMascotAvatar";

it("decodes the 4x local asset and keeps animation out of the list and reduced-motion header", async () => {
  await using _screen = await render(
    <div>
      <div data-list="">
        <DotMascotAvatar fallback="List fallback" />
      </div>
      <div data-header="">
        <DotMascotAvatar motion fallback="Header fallback" />
      </div>
    </div>,
  );
  const list = document.querySelector<HTMLImageElement>("[data-list] img")!;
  const header = document.querySelector<HTMLImageElement>("[data-header] img")!;
  await vi.waitFor(() => {
    expect(list.naturalWidth).toBe(112);
    expect(header.naturalWidth).toBe(112);
  });
  expect(list.currentSrc).toMatch(/^data:image\/png/);
  expect(document.querySelector("[data-list] source")).toBeNull();
  expect(document.querySelector("[data-header] source")?.getAttribute("media")).toBe(
    "(prefers-reduced-motion: no-preference)",
  );
  expect(header.currentSrc).toMatch(
    matchMedia("(prefers-reduced-motion: reduce)").matches
      ? /^data:image\/png/
      : /^data:image\/webp/,
  );
});
