import { defineConfig } from "vite";

export default defineConfig({
  base: "/fichas-vivus/access/",
  build: {
    outDir: "../access",
    emptyOutDir: true,
    rollupOptions: {
      input: "src/access.js",
      output: {
        entryFileNames: "access.js",
        assetFileNames: "access.[ext]"
      }
    }
  }
});
