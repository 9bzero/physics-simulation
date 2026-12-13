import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// VITE_BASE lets the same build serve from a GitHub Pages project path
// (https://<user>.github.io/physics-simulation/) or from the root locally.
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
