import { useCallback, useEffect, useRef, useState } from "react";
import {
  clampToBounds,
  createBall,
  createBalls,
  EARTH_GRAVITY,
  step,
  type Ball,
} from "./physics";

const MAX_BALLS = 200;
const STARTING_BALLS = 12;
/** Longest frame we simulate; longer gaps (tab switch) just slow down. */
const MAX_DT = 1 / 30;

interface Size {
  width: number;
  height: number;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ballsRef = useRef<Ball[]>([]);
  const sizeRef = useRef<Size>({ width: 640, height: 400 });

  const [gravity, setGravity] = useState(1); // slider units: 1 = Earth
  const [restitution, setRestitution] = useState(0.8);
  const [running, setRunning] = useState(true);
  const [showVectors, setShowVectors] = useState(false);
  const [fps, setFps] = useState(0);
  const [ballCount, setBallCount] = useState(0);

  // The render loop reads settings through a ref so changing a slider
  // doesn't tear down and restart the animation.
  const settingsRef = useRef({ gravity, restitution, running, showVectors });
  settingsRef.current = { gravity, restitution, running, showVectors };

  const reset = useCallback(() => {
    const { width, height } = sizeRef.current;
    ballsRef.current = createBalls(STARTING_BALLS, width, height);
    setBallCount(ballsRef.current.length);
  }, []);

  const spawnAt = useCallback((x: number, y: number) => {
    if (ballsRef.current.length >= MAX_BALLS) return;
    const { width, height } = sizeRef.current;
    const ball = createBall(x, y);
    // Keep the whole ball inside, even for clicks near an edge.
    ball.x = Math.min(Math.max(ball.x, ball.r), Math.max(ball.r, width - ball.r));
    ball.y = Math.min(Math.max(ball.y, ball.r), Math.max(ball.r, height - ball.r));
    ballsRef.current.push(ball);
    setBallCount(ballsRef.current.length);
  }, []);

  // Size the canvas to its container (keeping an 8:5 box), scaled for
  // the display's pixel ratio so balls stay sharp on retina screens.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const resize = () => {
      const width = Math.max(280, Math.min(wrap.clientWidth, 880));
      const height = Math.round((width * 5) / 8);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      sizeRef.current = { width, height };
      clampToBounds(ballsRef.current, width, height);
    };

    resize();
    reset();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [reset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let fpsEma = 60;
    let lastFpsUpdate = last;

    const draw = () => {
      const { width, height } = sizeRef.current;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Translucent fill leaves motion trails.
      ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
      ctx.fillRect(0, 0, width, height);

      for (const b of ballsRef.current) {
        const grad = ctx.createRadialGradient(
          b.x - b.r * 0.3,
          b.y - b.r * 0.3,
          b.r * 0.1,
          b.x,
          b.y,
          b.r,
        );
        grad.addColorStop(0, b.color + "dd");
        grad.addColorStop(1, b.color + "44");
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      if (settingsRef.current.showVectors) {
        ctx.strokeStyle = "#f8fafc";
        ctx.fillStyle = "#f8fafc";
        ctx.lineWidth = 1.5;
        for (const b of ballsRef.current) {
          const scale = 0.12; // px of arrow per px/s of velocity
          const tipX = b.x + b.vx * scale;
          const tipY = b.y + b.vy * scale;
          const angle = Math.atan2(b.vy, b.vx);
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(tipX - 7 * Math.cos(angle - 0.45), tipY - 7 * Math.sin(angle - 0.45));
          ctx.lineTo(tipX - 7 * Math.cos(angle + 0.45), tipY - 7 * Math.sin(angle + 0.45));
          ctx.closePath();
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const frameMs = now - last;
      last = now;
      if (frameMs > 0) {
        fpsEma = fpsEma * 0.9 + (1000 / frameMs) * 0.1;
        if (now - lastFpsUpdate > 500) {
          lastFpsUpdate = now;
          setFps(Math.round(fpsEma));
        }
      }

      const settings = settingsRef.current;
      if (settings.running) {
        const dt = Math.min(frameMs / 1000, MAX_DT);
        step(ballsRef.current, dt, {
          width: sizeRef.current.width,
          height: sizeRef.current.height,
          gravity: settings.gravity * EARTH_GRAVITY,
          restitution: settings.restitution,
        });
      }
      draw();
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    spawnAt(event.clientX - rect.left, event.clientY - rect.top);
  };

  const buttonStyle = {
    padding: "0.4rem 1rem",
    color: "#fff",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontWeight: 700,
    fontSize: "0.82rem",
  } as const;

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "1rem",
        padding: "1.5rem",
      }}
    >
      <h1 style={{ fontWeight: 800, fontSize: "1.5rem", color: "#f8fafc" }}>
        ⚽ Physics Simulation
      </h1>

      <div
        style={{
          display: "flex",
          gap: "0.75rem",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <button
          onClick={() => setRunning((r) => !r)}
          style={{ ...buttonStyle, background: running ? "#dc2626" : "#22c55e" }}
        >
          {running ? "Pause" : "Resume"}
        </button>
        <button
          onClick={() => spawnAt(sizeRef.current.width / 2, sizeRef.current.height / 4)}
          style={{ ...buttonStyle, background: "#0ea5e9" }}
        >
          + Ball
        </button>
        <button
          onClick={reset}
          style={{
            ...buttonStyle,
            background: "#1e293b",
            color: "#94a3b8",
            border: "1px solid #334155",
            fontWeight: 400,
          }}
        >
          Reset
        </button>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.4rem",
            fontSize: "0.82rem",
            color: "#94a3b8",
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={showVectors}
            onChange={(e) => setShowVectors(e.target.checked)}
            style={{ accentColor: "#38bdf8" }}
          />
          Velocity vectors
        </label>
        <span
          style={{
            fontSize: "0.82rem",
            color: "#64748b",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {ballCount} balls · {fps} FPS
        </span>
      </div>

      <div
        style={{
          display: "flex",
          gap: "1.5rem",
          flexWrap: "wrap",
          justifyContent: "center",
          fontSize: "0.82rem",
          color: "#94a3b8",
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          Gravity
          <input
            type="range"
            min="0"
            max="2"
            step="0.05"
            value={gravity}
            onChange={(e) => setGravity(+e.target.value)}
            style={{ accentColor: "#38bdf8", width: 100 }}
          />
          {gravity === 0 ? "zero-g" : `${gravity.toFixed(2)}× Earth`}
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          Restitution
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={restitution}
            onChange={(e) => setRestitution(+e.target.value)}
            style={{ accentColor: "#22c55e", width: 100 }}
          />
          {restitution.toFixed(2)}
        </label>
      </div>

      <div ref={wrapRef} style={{ width: "100%", maxWidth: 880, textAlign: "center" }}>
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          title="Click to spawn a ball"
          style={{
            borderRadius: 12,
            border: "1px solid #1e293b",
            maxWidth: "100%",
            cursor: "crosshair",
            background: "#0f172a",
          }}
        />
      </div>
      <p style={{ fontSize: "0.78rem", color: "#64748b" }}>
        Click anywhere in the box to spawn a ball with a random size, mass and
        velocity.
      </p>
    </div>
  );
}
