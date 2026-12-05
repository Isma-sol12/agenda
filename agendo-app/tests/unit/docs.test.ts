/* =========================================================
   Cohérence entre la documentation et le code (étape 2.9)

   Vérifié à chaque lancement des tests, donc dans la CI :
   1. chaque fichier source d'une couche est décrit dans le README de
      cette couche (directement, ou par son dossier) ;
   2. chaque fichier cité dans un README existe ;
   3. chaque commande « npm run … » citée existe dans package.json ;
   4. chaque seuil de couverture à 100 % annoncé correspond à vitest.config.ts.
   ========================================================= */
import { describe, expect, it } from "vitest";
import pkg from "../../package.json";

const readmes = import.meta.glob(["/README.md", "/src/**/README.md", "/docs/*.md"], { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const files = new Set(Object.keys(import.meta.glob(["/src/**/*.{ts,tsx,json,css}", "/tests/**/*.{ts,tsx,json}", "/*.{ts,js,json,html}", "/scripts/*.mjs"])));
// import.meta.glob ne renvoie jamais le fichier qui l'appelle : on ajoute ce test lui-même
files.add("/tests/unit/docs.test.ts");
const vitestConfig = Object.values(import.meta.glob("/vitest.config.ts", { eager: true, query: "?raw", import: "default" }))[0] as string;

const LAYERS = ["db", "domain", "engine", "features", "profiles", "services", "ui", "utils"] as const;
const isSource = (path: string) => /\.(ts|tsx)$/.test(path) && !/\.test\.(ts|tsx)$/.test(path) && !path.endsWith("/index.ts") && !path.includes("/data/");

describe("README de chaque couche : tous les fichiers sources sont décrits", () => {
  it.each(LAYERS)("src/%s", (layer) => {
    const readme = readmes[`/src/${layer}/README.md`];
    expect(readme, `src/${layer}/README.md manquant`).toBeDefined();
    const prefix = `/src/${layer}/`;
    const missing = [...files]
      .filter((f) => f.startsWith(prefix) && isSource(f))
      .map((f) => f.slice(prefix.length))
      .filter((rel) => {
        const parts = rel.split("/");
        const dirs = parts.slice(0, -1).map((_, i) => `${parts.slice(0, i + 1).join("/")}/`);
        // Un dossier ne compte que s'il est cité tel quel (`repositories/`), pas comme début d'un chemin
        return ![rel, parts.at(-1) as string].some((name) => (readme as string).includes(name)) && !dirs.some((d) => (readme as string).includes(`\`${d}\``));
      });
    expect(missing, `fichiers non décrits dans src/${layer}/README.md`).toEqual([]);
  });
});

describe("fichiers cités dans les README", () => {
  it.each(Object.keys(readmes).filter((p) => p.endsWith("README.md")))("%s : chaque fichier cité existe", (path) => {
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    const cited = [...(readmes[path] as string).matchAll(/`([\w./-]+\.(?:ts|tsx|json|mjs|css))`/g)].map((m) => m[1] as string);
    // Modèles de nom (agendo-AAAA-MM-JJ.json) : pas des fichiers
    const missing = cited.filter((c) => !c.includes("AAAA")).filter((c) => {
      const candidates = [`${dir}${c}`, `/${c}`, `/src/${c}`];
      // Un nom de fichier seul peut désigner un fichier d'un sous-dossier de la couche
      return !candidates.some((x) => files.has(x)) && ![...files].some((f) => f.startsWith(dir) && f.endsWith(`/${c}`));
    });
    expect(missing).toEqual([]);
  });
});

describe("commandes et seuils annoncés", () => {
  it("chaque « npm run … » des README existe", () => {
    const scripts = Object.keys(pkg.scripts);
    for (const [path, text] of Object.entries(readmes)) {
      for (const m of text.matchAll(/npm run ([\w:-]+)/g)) expect(scripts, `${path} : npm run ${m[1] as string}`).toContain(m[1]);
    }
  });
  it("chaque couche annoncée « 100 % » a bien un seuil bloquant à 100 %", () => {
    for (const layer of LAYERS) {
      const readme = readmes[`/src/${layer}/README.md`] as string;
      if (!readme.includes("100 %")) continue;
      expect(vitestConfig, layer).toContain(`"src/${layer}/**": { lines: 100, branches: 100, functions: 100, statements: 100 }`);
    }
  });
});
