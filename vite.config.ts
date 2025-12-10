// vite.config.ts
import { defineConfig } from "vite";
import wasm from "vite-plugin-wasm";
import topLevelAwait from "vite-plugin-top-level-await";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [wasm(), topLevelAwait(), tailwindcss()],
  build: {
    // Modern target so top-level await + WASM in deps are fine
    target: "es2020",
  },
  optimizeDeps: {
    // Important: don't prebundle lucid-cardano, let it keep its WASM loader
    exclude: ["lucid-cardano"],
    esbuildOptions: {
      target: "es2020",
    },
  },
});
