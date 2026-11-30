/* =========================================================
   demarrage.js – lancé en dernier, quand tous les onglets
   sont chargés
   ========================================================= */

/* Onglet indiqué dans l'adresse (#horaire…) ou « Aujourd'hui » */
ouvrirOnglet(location.hash.slice(1));

/* L'écran « Aujourd'hui » se met à jour tout seul :
   - chaque minute (cours en cours, temps restant)
   - quand on revient dans l'app (ex. le lendemain matin) */
function rafraichirAujourdhui() {
  const formulaireOuvert = document.getElementById("modale").open;
  if (ongletActif === "aujourdhui" && !formulaireOuvert) rafraichir();
  else majBadges();
}
setInterval(rafraichirAujourdhui, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") rafraichirAujourdhui();
});

/* ---------- Mode hors ligne (service worker) ----------
   Ne fonctionne que si l'app est servie en http(s),
   pas en ouvrant le fichier directement (file://). */
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js");
}
