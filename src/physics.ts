// Pure 2D ball physics: no DOM, no React. Everything here works in
// pixels and seconds, so the simulation speed does not depend on the
// display's refresh rate.
//
// Balls are mutated in place by `step` — at a few hundred balls that is
// cheaper than allocating a fresh array every frame, and the caller
// (the render loop) owns the array anyway.

export interface Ball {
  x: number;
  y: number;
  vx: number; // px/s
  vy: number; // px/s
  r: number;
  mass: number;
  color: string;
}

export interface StepOptions {
  width: number;
  height: number;
  /** Downward acceleration in px/s². 0 is zero-g. */
  gravity: number;
  /** Bounciness, 0 (dead stop) to 1 (perfectly elastic). */
  restitution: number;
}

export const COLORS = [
  "#38bdf8",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#a855f7",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
];

/**
 * Gravity at slider value 1 ("Earth"). Picked so a ball dropped from the
 * top of the canvas reaches the floor in a bit under a second — close to
 * how the original per-frame version felt at 60 fps.
 */
export const EARTH_GRAVITY = 720; // px/s²

const MIN_RADIUS = 10;
const MAX_RADIUS = 24;
const MAX_SPAWN_SPEED = 220; // px/s
/** Below this impact speed a ball resting on the floor stops bouncing. */
const REST_SPEED = 25; // px/s
/** Rolling friction for balls resting on the floor, px/s². */
const GROUND_FRICTION = 260;
/** Hard cap on physics substeps per frame, so a huge dt can't stall us. */
const MAX_SUBSTEPS = 64;

type Rng = () => number;

const rand = (rng: Rng, a: number, b: number) => a + rng() * (b - a);

/** Mass grows with area, so a ball twice as wide is four times as heavy. */
export function massForRadius(r: number): number {
  return (r / MIN_RADIUS) ** 2;
}

export function createBall(x: number, y: number, rng: Rng = Math.random): Ball {
  const r = rand(rng, MIN_RADIUS, MAX_RADIUS);
  return {
    x,
    y,
    vx: rand(rng, -MAX_SPAWN_SPEED, MAX_SPAWN_SPEED),
    vy: rand(rng, -MAX_SPAWN_SPEED, MAX_SPAWN_SPEED),
    r,
    mass: massForRadius(r),
    color: COLORS[Math.floor(rng() * COLORS.length)],
  };
}

/**
 * A starting set of balls scattered inside the bounds. Tries to avoid
 * spawning balls on top of each other; if the box is crowded it gives up
 * after a few attempts and lets the overlap resolver sort it out.
 */
export function createBalls(
  count: number,
  width: number,
  height: number,
  rng: Rng = Math.random,
): Ball[] {
  const balls: Ball[] = [];
  for (let i = 0; i < count; i++) {
    let ball = createBall(width / 2, height / 2, rng);
    for (let attempt = 0; attempt < 40; attempt++) {
      ball = {
        ...ball,
        x: rand(rng, ball.r, Math.max(ball.r, width - ball.r)),
        y: rand(rng, ball.r, Math.max(ball.r, height - ball.r)),
      };
      const overlapping = balls.some(
        (other) =>
          Math.hypot(other.x - ball.x, other.y - ball.y) < other.r + ball.r,
      );
      if (!overlapping) break;
    }
    balls.push(ball);
  }
  return balls;
}

/** Keep every ball fully inside the box (used after a resize). */
export function clampToBounds(balls: Ball[], width: number, height: number): void {
  for (const b of balls) {
    b.x = Math.min(Math.max(b.x, b.r), Math.max(b.r, width - b.r));
    b.y = Math.min(Math.max(b.y, b.r), Math.max(b.r, height - b.r));
  }
}

/**
 * Resolve one pair of balls: push them apart if they overlap, then apply
 * an impulse along the line between their centres if they are moving
 * towards each other. With restitution 1 this is a textbook elastic
 * collision — momentum and kinetic energy are both conserved.
 */
export function collidePair(a: Ball, b: Ball, restitution: number): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.r + b.r;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return;

  const dist = Math.sqrt(distSq);
  // Exactly concentric balls have no natural normal; pick one.
  const nx = dist > 0 ? dx / dist : 1;
  const ny = dist > 0 ? dy / dist : 0;

  // Positional correction, split by inverse mass so the heavier ball
  // moves less. Without this, overlapping balls stay stuck together.
  const overlap = minDist - dist;
  const totalInvMass = 1 / a.mass + 1 / b.mass;
  const aShare = (1 / a.mass / totalInvMass) * overlap;
  const bShare = (1 / b.mass / totalInvMass) * overlap;
  a.x -= nx * aShare;
  a.y -= ny * aShare;
  b.x += nx * bShare;
  b.y += ny * bShare;

  // Relative velocity along the normal; positive means separating.
  const relVx = b.vx - a.vx;
  const relVy = b.vy - a.vy;
  const relNormalSpeed = relVx * nx + relVy * ny;
  if (relNormalSpeed >= 0) return;

  const impulse =
    (-(1 + restitution) * relNormalSpeed) / totalInvMass;
  a.vx -= (impulse / a.mass) * nx;
  a.vy -= (impulse / a.mass) * ny;
  b.vx += (impulse / b.mass) * nx;
  b.vy += (impulse / b.mass) * ny;
}

function collideWithWalls(b: Ball, opts: StepOptions): void {
  const { width, height, gravity, restitution } = opts;

  if (b.x - b.r < 0) {
    b.x = b.r;
    if (b.vx < 0) b.vx = -b.vx * restitution;
  } else if (b.x + b.r > width) {
    b.x = width - b.r;
    if (b.vx > 0) b.vx = -b.vx * restitution;
  }

  if (b.y - b.r < 0) {
    b.y = b.r;
    if (b.vy < 0) b.vy = -b.vy * restitution;
  } else if (b.y + b.r > height) {
    b.y = height - b.r;
    if (b.vy > 0) {
      // A slow impact under gravity settles instead of jittering
      // forever with ever-smaller bounces.
      b.vy =
        gravity > 0 && b.vy * restitution < REST_SPEED
          ? 0
          : -b.vy * restitution;
    }
  }
}

function substep(balls: Ball[], dt: number, opts: StepOptions): void {
  for (const b of balls) {
    b.vy += opts.gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  // O(n²) pair checks. Fine for the ~100 balls this demo targets;
  // a spatial hash would be the next step if that ever changes.
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      collidePair(balls[i], balls[j], opts.restitution);
    }
  }

  for (const b of balls) {
    collideWithWalls(b, opts);
    // Rolling friction: a ball resting on the floor slows to a stop
    // instead of sliding forever (matters most at restitution 0).
    const restingOnFloor =
      opts.gravity > 0 && b.vy === 0 && b.y + b.r >= opts.height - 0.5;
    if (restingOnFloor && b.vx !== 0) {
      const slowdown = GROUND_FRICTION * dt;
      b.vx =
        Math.abs(b.vx) <= slowdown ? 0 : b.vx - Math.sign(b.vx) * slowdown;
    }
  }
}

/**
 * Advance the simulation by `dt` seconds.
 *
 * Fast balls are substepped so none of them moves more than half the
 * smallest radius in one substep — otherwise a quick ball can tunnel
 * straight through a wall or another ball between frames.
 */
export function step(balls: Ball[], dt: number, opts: StepOptions): void {
  if (dt <= 0 || balls.length === 0) return;

  let maxSpeed = 0;
  let minRadius = Infinity;
  for (const b of balls) {
    maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
    minRadius = Math.min(minRadius, b.r);
  }
  const maxTravel = maxSpeed * dt + Math.abs(opts.gravity) * dt * dt;
  const substeps = Math.min(
    MAX_SUBSTEPS,
    Math.max(1, Math.ceil(maxTravel / (minRadius * 0.5))),
  );
  const subDt = dt / substeps;
  for (let i = 0; i < substeps; i++) substep(balls, subDt, opts);
}

export function totalMomentum(balls: Ball[]): { x: number; y: number } {
  return balls.reduce(
    (sum, b) => ({ x: sum.x + b.mass * b.vx, y: sum.y + b.mass * b.vy }),
    { x: 0, y: 0 },
  );
}

export function totalKineticEnergy(balls: Ball[]): number {
  return balls.reduce(
    (sum, b) => sum + 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy),
    0,
  );
}
