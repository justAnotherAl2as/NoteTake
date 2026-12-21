import { defineConfig, type Plugin } from "vite";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import { readFileSync } from "node:fs";

const host = process.env.TAURI_DEV_HOST;
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

/** The web editor (vite build --mode web) uses platform.web.ts wherever the code imports platform.ts. */
const webPlatform = (): Plugin => ({
  name: "notetake-web-platform",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!source.endsWith("/platform.ts")) return null;
    return this.resolve(source.replace(/platform\.ts$/, "platform.web.ts"), importer, { ...options, skipSelf: true });
  },
});

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(version) },
  ...(mode === "web" && {
    plugins: [webPlatform()],
    base: "./", // GitHub Pages serves the editor from a folder (/WebNoteTake/).
    build: { outDir: "dist-web", emptyOutDir: true, modulePreload: { polyfill: false } },
  }),

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
