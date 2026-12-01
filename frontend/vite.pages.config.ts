import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Versión estática para GitHub Pages: la API se atiende en el navegador (src/estatico) con los datos
// exportados por scripts/exportar_pages.py en frontend/estatico/datos.
//   npx vite --config vite.pages.config.ts              (desarrollo)
//   npx vite build --config vite.pages.config.ts         (→ dist-pages/)
const BASE = process.env.BASE_PAGES ?? "/recomendador-pet-supplies/";
const DATOS = resolve(__dirname, "estatico/datos");

const estatico = (): Plugin => ({
  name: "huella-estatico",
  transformIndexHtml: { order: "pre", handler: (html) => html.replace("/src/main.tsx", "/src/estatico/entrada.ts") },
  configureServer(server) {
    // en desarrollo, sirve los datos exportados bajo <base>datos/
    server.middlewares.use((req, res, next) => {
      const prefijo = `${BASE}datos/`;
      if (!req.url?.startsWith(prefijo)) return next();
      const archivo = resolve(DATOS, decodeURIComponent(req.url.slice(prefijo.length).split("?")[0]));
      if (!archivo.startsWith(DATOS) || !existsSync(archivo)) return next();
      res.setHeader("Content-Type", archivo.endsWith(".json") ? "application/json" : "application/octet-stream");
      import("node:fs").then((fs) => fs.createReadStream(archivo).pipe(res));
    });
  },
  closeBundle() {
    const salida = resolve(__dirname, "dist-pages");
    if (existsSync(DATOS)) cpSync(DATOS, resolve(salida, "datos"), { recursive: true });
    // GitHub Pages: rutas profundas (/producto/12) caen en 404.html → misma app.
    cpSync(resolve(salida, "index.html"), resolve(salida, "404.html"));
  },
});

export default defineConfig({
  base: BASE,
  plugins: [react(), estatico()],
  build: { outDir: "dist-pages", emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 700 },
});
