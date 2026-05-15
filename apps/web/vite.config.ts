import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@recipe-vault/shared": path.resolve(__dirname, "../../packages/shared/src")
    }
  },
  server: {
    port: 5173
  }
});
