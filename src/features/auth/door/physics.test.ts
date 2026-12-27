import { expect, it } from "vitest";

import { hang } from "./physics";

const made = () =>
  hang({ nail: { x: 200, y: 0 }, width: 160, height: 180, drop: 70 });
const run = (sign: ReturnType<typeof made>, seconds: number) => {
  let moving = true;
  for (let t = 0; t < seconds; t += 1 / 60) moving = sign.advance(1 / 60);
  return moving;
};

it("hangs straight, swings when pushed, and comes to rest", () => {
  const sign = made();
  run(sign, 1);
  expect(Math.abs(sign.pose().angle)).toBeLessThan(0.01);
  sign.push(700);
  run(sign, 0.2);
  expect(Math.abs(sign.pose().angle)).toBeGreaterThan(0.02);
  expect(run(sign, 20)).toBe(false);
  expect(Math.abs(sign.pose().angle)).toBeLessThan(0.02);
});

it("without its right cord hangs askew, then straight once hung again", () => {
  const sign = made();
  sign.unhook();
  run(sign, 6);
  expect(sign.pose().angle).toBeGreaterThan(0.4);
  sign.rehang();
  run(sign, 8);
  expect(Math.abs(sign.pose().angle)).toBeLessThan(0.03);
});

it.each([
  [2000, -900],
  [-1500, 40],
  [200, -600],
  [260, 3000],
])("comes back whole, pulled hard to %i, %i", (x, y) => {
  for (const grip of [0.05, 0.5, 0.95]) {
    const sign = made();
    sign.hold({ u: grip, v: grip, x, y });
    run(sign, 2);
    sign.hold(null);
    run(sign, 12);
    const pose = sign.pose();
    expect(Math.abs(pose.x - 200)).toBeLessThan(6);
    expect(Math.abs(pose.y - 160)).toBeLessThan(12);
    expect(Math.abs(pose.angle)).toBeLessThan(0.05);
  }
});
