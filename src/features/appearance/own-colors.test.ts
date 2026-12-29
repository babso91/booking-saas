import { expect, it } from "vitest";

import { contrast } from "@/lib/color/contrast";

import { defaultFinish, finishKey, finishOptions, readFinish } from "./finish";
import { ownColorsCss } from "./own-colors";

const rooms = {
  light: { paper: "#F6F1EB", paperRaised: "#FFFDF9", ink: "#231C18" },
  dark: { paper: "#14110F", paperRaised: "#211C19", ink: "#F6F1EB" },
};
const css = (choice: object, glass = false) =>
  ownColorsCss({ ...defaultFinish, ...choice }, rooms, glass);

it("leaves her universe alone until she picks a colour", () => {
  expect(css({})).toBe("");
});

it("keeps her icon colour, and only strengthens it where it would vanish", () => {
  expect(css({ iconColor: "#1e4fd6" })).toContain(
    ".menu-room > svg{color:light-dark(#1E4FD6,",
  );
  const [, light, dark] = css({ iconColor: "#f6f1eb" }).match(
    /menu-room > svg\{color:light-dark\((#\w+),(#\w+)\)/,
  )!;
  expect(contrast(light!, rooms.light.paper)).toBeGreaterThanOrEqual(3);
  expect(dark).toBe("#F6F1EB");
});

it.each([
  ["#f6e7c8", "#000000"],
  ["#101820", "#FFFFFF"],
])("writes readably on a %s bar", (barColor, ink) => {
  expect(css({ barColor })).toContain(`--nav-label:${ink};`);
});

it("saves only real colours, and reads them back for their membership", () => {
  expect(finishOptions.shape.barColor.safeParse("red;}").success).toBe(false);
  const data = {
    [finishKey("a", "barColor")]: "#112233",
    [finishKey("a", "iconColor")]: "url(x)",
  };
  expect(readFinish(data, "a")).toEqual({
    ...defaultFinish,
    barColor: "#112233",
  });
  expect(readFinish(data, "b")).toEqual(defaultFinish);
});
