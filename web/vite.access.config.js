import { defineConfig } from "vite";

export default defineConfig({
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
