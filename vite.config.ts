import path from "node:path";
import { defineConfig, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

/**
 * Pan's V3 game is a static ES-module app shipped verbatim from public/play/.
 * Static hosts (Cloudflare Pages) serve /play/ -> /play/index.html and redirect
 * /play -> /play/. This mirrors that behaviour for `vite` and `vite preview`
 * so the SPA history fallback never swallows the game.
 */
function serveV3Game(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url ?? "";
    const [pathname, query = ""] = url.split("?");
    const qs = query ? `?${query}` : "";
    if (pathname === "/play") {
      res.statusCode = 301;
      res.setHeader("Location", `/play/${qs}`);
      res.end();
      return;
    }
    if (pathname === "/play/") req.url = `/play/index.html${qs}`;
    next();
  };
  return {
    name: "serve-v3-game",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
}

export default defineConfig({
  plugins: [
    serveV3Game(),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { port: 8080, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 1200 },
});
