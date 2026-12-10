import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "url";

export default defineConfig({
  base: "/album-list/",
  plugins: [react(), tailwindcss()],
  // Spotify only accepts loopback IPs (not "localhost") as dev redirect URIs,
  // so the dev server runs at http://127.0.0.1:5173/album-list/
  server: { host: "127.0.0.1" },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
