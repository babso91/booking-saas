import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

// On the server nothing else calls these routes: one left out never runs.
it("the server's clock calls every cron route", () => {
  const compose = readFileSync("deploy/hetzner/compose.yml", "utf8");
  const called = [...compose.matchAll(/^ +"([a-z-]+)": \d+,$/gm)].map(
    ([, job]) => job,
  );
  const routes = readdirSync("src/app/api/cron", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  expect(called.sort()).toEqual(routes.sort());
});
