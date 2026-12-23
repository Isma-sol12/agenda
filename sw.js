/* =========================================================
   sw.js – service worker : rend l'app utilisable hors ligne
   Il met en cache tous les fichiers de l'app au premier
   chargement, puis les sert même sans connexion.
   ⚠️ Change le numéro de VERSION à chaque mise à jour du code,
   sinon l'iPhone garde l'ancienne version en cache.
   ========================================================= */

const VERSION = "agenda-v11";

const FICHIERS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./js/donnees.js",
  "./js/app.js",
  "./js/horaire.js",
  "./js/matieres.js",
  "./js/devoirs.js",
  "./js/evaluations.js",
  "./js/moyennes.js",
  "./js/objectif.js",
  "./js/aujourdhui.js",
  "./js/sauvegarde.js",
  "./js/vacances.js",
  "./js/demarrage.js",
  "./manifest.webmanifest",
  "./icones/icone-180.png",
  "./icones/icone-192.png",
  "./icones/icone-512.png",
];

/* Installation : on télécharge et on met tout en cache */
self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)));
  self.skipWaiting();
});

/* Activation : on supprime les anciens caches de CETTE app (Agendo, dans app/, a les siens sur le même site) */
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(cles =>
      Promise.all(cles.filter(c => c.startsWith("agenda-") && c !== VERSION).map(c => caches.delete(c))))
  );
  self.clients.claim();
});

/* Requêtes : réseau d'abord (pour avoir la dernière version),
   et si pas de connexion, on prend la copie en cache */
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then(reponse => {
        const copie = reponse.clone();
        caches.open(VERSION).then(c => c.put(e.request, copie));
        return reponse;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
