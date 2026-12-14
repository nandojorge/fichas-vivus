import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  base: command === "serve" ? "/" : "/fichas-vivus/agenda/",
  build: {
    outDir: "../agenda",
    emptyOutDir: true
  }
}));
