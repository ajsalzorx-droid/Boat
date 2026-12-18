// Windows Application Control blocks Next's native compiler (next-swc.win32-x64-msvc.node), so
// Next falls back to the WebAssembly compiler. It only looks for that fallback in
// node_modules/next/wasm/@next/swc-wasm-nodejs (where it tries to download it, which fails here),
// so copy the installed @next/swc-wasm-nodejs devDependency there. Runs after every npm install.
import { cpSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
try {
  const src = path.dirname(require.resolve("@next/swc-wasm-nodejs/package.json"));
  const dest = path.join(path.dirname(require.resolve("next/package.json")), "wasm", "@next", "swc-wasm-nodejs");
  if (!existsSync(path.join(dest, "wasm.js"))) {
    cpSync(src, dest, { recursive: true });
    console.log("Copied @next/swc-wasm-nodejs to", dest);
  }
} catch (e) {
  // Not installed (e.g. production install without devDependencies): Next uses the native compiler
  console.log("Skipped the SWC WebAssembly copy:", e.message);
}
