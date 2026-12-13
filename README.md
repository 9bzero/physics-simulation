# physics-simulation

2D elastic collision playground. Add balls, mess with gravity, watch them bounce.

![Physics simulation with a dozen coloured balls bouncing in a box](docs/screenshot.png)

## Physics

Collision detection is circle-to-circle. When two balls overlap, they're
pushed apart (the heavier one moves less) and an impulse is applied along
the line between their centres, scaled by the restitution coefficient.
At restitution 1.0 that's a textbook elastic collision: momentum and
kinetic energy are both conserved, so equal-mass balls simply swap
velocities head-on and heavier balls push lighter ones around. Wall
collisions reflect the velocity component pointing into the wall, again
scaled by restitution.

Mass follows area — a ball twice as wide is four times as heavy — so the
random sizes you spawn genuinely behave differently.

Gravity is a constant downward acceleration. The slider is in multiples
of "Earth" gravity: 0 is zero-g, 1 is Earth, and 2 is chaos. Crank it up
and everything hits the floor immediately, which is educational in a
bleak sort of way. At restitution 0, balls that land on the floor roll
to a stop instead of sliding forever.

The simulation runs in pixels and seconds, not per-frame steps, so it
behaves the same on a 60 Hz and a 144 Hz display. Fast balls are
substepped internally so they can't tunnel through walls or each other
between frames.

## Features

- Click anywhere in the box to spawn a ball (random size, mass and velocity)
- Gravity slider (0 = zero-g, 1 = Earth, up to 2×)
- Restitution (bounciness) coefficient — 1.0 is perfectly elastic, 0 means balls hit the floor and stop
- Velocity vectors toggle
- FPS counter and ball count
- Pause / reset
- Canvas resizes with the window and stays sharp on retina displays

## Run

```bash
npm install
npm run dev
```

## Test

The physics lives in `src/physics.ts`, separate from the React/canvas
rendering in `src/App.tsx`, and is covered by Vitest tests (elastic
collisions, momentum/energy conservation, tunneling, settling, resize
clamping):

```bash
npm test
npm run build
```

## Notes

No spatial partitioning — collision checks are O(n²). Runs fine up to
~100 balls (spawning caps at 200). Above that, frame rate will drop.
Quadtree or spatial hashing would fix it; not worth the complexity for
a demo.
