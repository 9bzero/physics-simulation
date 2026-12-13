import { describe, expect, it } from "vitest";
import {
  clampToBounds,
  collidePair,
  createBall,
  createBalls,
  EARTH_GRAVITY,
  massForRadius,
  step,
  totalKineticEnergy,
  totalMomentum,
  type Ball,
  type StepOptions,
} from "./physics";

const ball = (partial: Partial<Ball>): Ball => ({
  x: 100,
  y: 100,
  vx: 0,
  vy: 0,
  r: 10,
  mass: 1,
  color: "#fff",
  ...partial,
});

const opts = (partial: Partial<StepOptions> = {}): StepOptions => ({
  width: 640,
  height: 400,
  gravity: 0,
  restitution: 1,
  ...partial,
});

/** Deterministic rng so spawn tests don't flake. */
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

describe("spawning", () => {
  it("gives bigger balls more mass (mass follows area)", () => {
    expect(massForRadius(20)).toBeCloseTo(4 * massForRadius(10));
    const b = createBall(50, 60, seeded(7));
    expect(b.mass).toBeCloseTo(massForRadius(b.r));
    expect(b.x).toBe(50);
    expect(b.y).toBe(60);
  });

  it("spawns balls inside the bounds without overlaps", () => {
    const balls = createBalls(12, 640, 400, seeded(42));
    expect(balls).toHaveLength(12);
    for (const b of balls) {
      expect(b.x).toBeGreaterThanOrEqual(b.r);
      expect(b.x).toBeLessThanOrEqual(640 - b.r);
      expect(b.y).toBeGreaterThanOrEqual(b.r);
      expect(b.y).toBeLessThanOrEqual(400 - b.r);
    }
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const d = Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y);
        expect(d).toBeGreaterThanOrEqual(balls[i].r + balls[j].r - 0.001);
      }
    }
  });
});

describe("integration", () => {
  it("moves in a straight line in zero-g", () => {
    const balls = [ball({ vx: 120, vy: -60 })];
    step(balls, 0.5, opts());
    expect(balls[0].x).toBeCloseTo(160);
    expect(balls[0].y).toBeCloseTo(70);
  });

  it("accelerates downward under gravity", () => {
    const balls = [ball({ y: 50 })];
    step(balls, 0.5, opts({ gravity: EARTH_GRAVITY, height: 2000 }));
    expect(balls[0].vy).toBeCloseTo(EARTH_GRAVITY * 0.5, 0);
    expect(balls[0].y).toBeGreaterThan(50);
  });

  it("gives roughly the same result at 30 fps and 120 fps", () => {
    const run = (fps: number) => {
      const balls = [ball({ x: 50, y: 50, vx: 90 })];
      for (let i = 0; i < fps; i++) {
        step(balls, 1 / fps, opts({ gravity: EARTH_GRAVITY, height: 2000 }));
      }
      return balls[0];
    };
    const slow = run(30);
    const fast = run(120);
    expect(Math.abs(slow.y - fast.y)).toBeLessThan(15);
    expect(Math.abs(slow.vy - fast.vy)).toBeLessThan(1);
    expect(slow.x).toBeCloseTo(fast.x, 0);
  });

  it("ignores zero or negative dt", () => {
    const balls = [ball({ vx: 100 })];
    step(balls, 0, opts());
    step(balls, -1, opts());
    expect(balls[0].x).toBe(100);
  });
});

describe("walls", () => {
  it("reflects velocity scaled by restitution", () => {
    const balls = [ball({ x: 15, vx: -100 })];
    step(balls, 0.1, opts({ restitution: 0.5 }));
    expect(balls[0].x).toBeGreaterThanOrEqual(balls[0].r);
    expect(balls[0].vx).toBeCloseTo(50);
  });

  it("does not tunnel through a wall at high speed", () => {
    const balls = [ball({ x: 600, vx: 5000 })];
    step(balls, 1 / 60, opts());
    expect(balls[0].x + balls[0].r).toBeLessThanOrEqual(640);
    expect(balls[0].vx).toBeLessThan(0);
  });

  it("settles on the floor instead of jittering", () => {
    const balls = [ball({ y: 380, vy: 10 })];
    for (let i = 0; i < 240; i++) {
      step(balls, 1 / 60, opts({ gravity: EARTH_GRAVITY, restitution: 0.8 }));
    }
    expect(balls[0].y).toBeCloseTo(400 - balls[0].r);
    expect(balls[0].vy).toBe(0);
  });

  it("comes to a full stop on the floor at restitution 0", () => {
    const balls = [ball({ x: 100, y: 200, vx: 150, vy: 50 })];
    for (let i = 0; i < 600; i++) {
      step(balls, 1 / 60, opts({ gravity: EARTH_GRAVITY, restitution: 0 }));
    }
    expect(balls[0].y).toBeCloseTo(400 - balls[0].r);
    expect(balls[0].vy).toBe(0);
    expect(balls[0].vx).toBe(0);
  });
});

describe("ball-to-ball collisions", () => {
  it("equal masses exchange velocities in a head-on elastic hit", () => {
    const a = ball({ x: 100, vx: 100 });
    const b = ball({ x: 119, vx: -100 });
    collidePair(a, b, 1);
    expect(a.vx).toBeCloseTo(-100);
    expect(b.vx).toBeCloseTo(100);
  });

  it("conserves momentum and kinetic energy when elastic", () => {
    const balls = [
      ball({ x: 100, y: 100, vx: 140, vy: 30, r: 12, mass: massForRadius(12) }),
      ball({ x: 118, y: 108, vx: -40, vy: -70, r: 20, mass: massForRadius(20) }),
    ];
    const pBefore = totalMomentum(balls);
    const keBefore = totalKineticEnergy(balls);
    collidePair(balls[0], balls[1], 1);
    const pAfter = totalMomentum(balls);
    expect(pAfter.x).toBeCloseTo(pBefore.x, 6);
    expect(pAfter.y).toBeCloseTo(pBefore.y, 6);
    expect(totalKineticEnergy(balls)).toBeCloseTo(keBefore, 6);
  });

  it("a heavy ball barely slows down hitting a light one", () => {
    const heavy = ball({ x: 100, vx: 100, r: 24, mass: massForRadius(24) });
    const light = ball({ x: 133, vx: 0, r: 10, mass: massForRadius(10) });
    collidePair(heavy, light, 1);
    expect(heavy.vx).toBeGreaterThan(60);
    expect(light.vx).toBeGreaterThan(140);
  });

  it("separates overlapping balls, heavier one moving less", () => {
    const a = ball({ x: 100, r: 10, mass: 1 });
    const b = ball({ x: 112, r: 10, mass: 4 });
    collidePair(a, b, 1);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(20);
    expect(100 - a.x).toBeGreaterThan(b.x - 112);
  });

  it("does not add energy to balls already moving apart", () => {
    const a = ball({ x: 100, vx: -50 });
    const b = ball({ x: 115, vx: 50 });
    collidePair(a, b, 1);
    expect(a.vx).toBe(-50);
    expect(b.vx).toBe(50);
  });

  it("a fast ball does not tunnel through another ball", () => {
    const fast = ball({ x: 100, y: 200, vx: 6000 });
    const target = ball({ x: 200, y: 200, vx: 0 });
    step([fast, target], 1 / 60, opts());
    // It must have hit the target rather than passing through it.
    expect(target.vx).toBeGreaterThan(0);
    expect(fast.x).toBeLessThan(target.x);
  });

  it("restitution below 1 loses kinetic energy but keeps momentum", () => {
    const balls = [
      ball({ x: 100, vx: 100 }),
      ball({ x: 119, vx: -100 }),
    ];
    const pBefore = totalMomentum(balls);
    const keBefore = totalKineticEnergy(balls);
    collidePair(balls[0], balls[1], 0.5);
    expect(totalMomentum(balls).x).toBeCloseTo(pBefore.x, 6);
    expect(totalKineticEnergy(balls)).toBeLessThan(keBefore);
  });
});

describe("resize handling", () => {
  it("clamps balls back inside a shrunken box", () => {
    const balls = [ball({ x: 600, y: 380, r: 15 })];
    clampToBounds(balls, 320, 200);
    expect(balls[0].x).toBe(305);
    expect(balls[0].y).toBe(185);
  });
});
