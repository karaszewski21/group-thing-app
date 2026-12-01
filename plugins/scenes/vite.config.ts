import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The editor imports `sceneLayout.ts` and `sceneCopy.ts` from
// `src/frontend/src/features/scenes/` by relative path, so the dev server may
// read the repository root.
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // nginx serves the build under /plugins/scenes/; the dev server at the root.
  base: command === "build" ? "/plugins/scenes/" : "/",
  server: {
    port: 3005,
    strictPort: true,
    fs: { allow: [repoRoot] },
    // `index.html` loads the host's SDK and stylesheet from the same origin.
    proxy: { "/assets": "http://localhost:5173" },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
}));
