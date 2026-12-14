import { defineConfig } from "vite";

export default defineConfig({
  base: "/fichas-vivus/clinica/",
  build: {
    outDir: "../clinica",
    emptyOutDir: true,
    rollupOptions: { input: "clinical.html" }
  }
});
