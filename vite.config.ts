import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const threeEntry = fileURLToPath(new URL("./node_modules/three/build/three.module.js", import.meta.url));

export default defineConfig({
  base: "./",
  resolve: {
    alias: [
      {       find: /^three$/,
      replacement: threeEntry, },
    ],
  },
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  build: {
    target: "es2020",
    assetsInlineLimit: 4096,
    cssCodeSplit: false,
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three/build/three.core.js")) return "three-core";
          if (id.includes("node_modules/three/build/three.module.js")) return "three-render";
          return undefined;
        },
      },
    },
  },
});
