import { expect, it } from "vite-plus/test";
import { projectInitials } from "./project-initials";
it.each([
  ["Lynxus Pro", "LP"],
  ["my-project", "MP"],
  ["Mobile", "MO"],
  ["灵枢", "灵枢"],
  ["", "··"],
])("uses the project abbreviation for %s", (title, expected) => {
  expect(projectInitials(title)).toBe(expected);
});
