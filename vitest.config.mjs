// Unit tests (npm test): Vitest runs the *.test.ts files under src/ in Node.
// Plain JavaScript like next.config.mjs. "@/..." imports point to src/, as in tsconfig.json.
// Rollup's native file is blocked by Windows Application Control on this machine, so package.json
// overrides Rollup with its WebAssembly build (@rollup/wasm-node); Next.js itself does not use it.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
