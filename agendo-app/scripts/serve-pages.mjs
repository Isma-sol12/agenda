/* =========================================================
   Serveur statique minimal qui reproduit GitHub Pages pour les tests :
   le dossier ../app est servi sous http://localhost:4173/agenda/app/
   (aucune dépendance ; utilisé par Playwright et pour vérifier le build)
   ========================================================= */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = resolve(fileURLToPath(new URL("../../app", import.meta.url)));
const PREFIXE = "/agenda/app/";
const PORT = Number(process.env.PORT ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith(PREFIXE)) { res.writeHead(404).end("Hors de /agenda/app/"); return; }
  // Empêche de sortir du dossier (../)
  let chemin = normalize(join(RACINE, decodeURIComponent(url.pathname.slice(PREFIXE.length))));
  if (!chemin.startsWith(RACINE)) { res.writeHead(403).end(); return; }
  try {
    if ((await stat(chemin)).isDirectory()) chemin = join(chemin, "index.html");
    const contenu = await readFile(chemin);
    res.writeHead(200, { "content-type": TYPES[extname(chemin)] ?? "application/octet-stream" }).end(contenu);
  } catch {
    res.writeHead(404).end("Introuvable");
  }
}).listen(PORT, () => console.log(`Agendo servi sur http://localhost:${PORT}${PREFIXE}`));
