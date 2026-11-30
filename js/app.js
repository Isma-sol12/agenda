/* =========================================================
   app.js – navigation et affichage des onglets
   Chaque onglet a une fonction « vueXxx() » qui remplit
   la zone <main id="vue">.
   ========================================================= */

const elVue = document.getElementById("vue");
const elTitre = document.getElementById("titre");
const elActions = document.getElementById("actions-entete");

/* Petite fonction pour éviter d'injecter du HTML par erreur
   (ex. si une description contient « < ») */
function echapper(texte) {
  return String(texte ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/* HTML du rond coloré d'une matière */
function pastille(m) {
  // color-mix : version claire de la couleur (fonctionne avec tous les formats de couleur)
  return `<span class="pastille" style="background:color-mix(in srgb, ${m.couleur} 20%, transparent)">${m.icone}</span>`;
}

/* ---------- Dates ---------- */

/* « 2026-12-03 » → objet Date (à minuit, heure locale) */
function dateDepuisISO(iso) {
  const [a, m, j] = iso.split("-").map(Number);
  return new Date(a, m - 1, j);
}

/* Nombre de jours entre aujourd'hui et la date (négatif = passé) */
function ecartJours(iso) {
  return Math.round((dateDepuisISO(iso) - dateDepuisISO(aujourdhuiISO())) / 86400000);
}

/* « 2026-12-03 » → « jeu. 3 déc. » */
function dateCourte(iso) {
  return dateDepuisISO(iso).toLocaleDateString("fr-CH", { weekday: "short", day: "numeric", month: "short" });
}

/* « aujourd'hui », « demain », « dans 3 jours », « il y a 2 jours »… */
function dateRelative(iso) {
  const n = ecartJours(iso);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return "demain";
  if (n === -1) return "hier";
  if (n === 2) return "après-demain";
  return n > 0 ? `dans ${n} jours` : `il y a ${-n} jours`;
}

/* Liste <option> des matières pour un menu déroulant */
function optionsMatieres(idChoisi) {
  return D.matieres.map(m =>
    `<option value="${m.id}" ${m.id === idChoisi ? "selected" : ""}>${m.icone} ${echapper(m.nom)}</option>`).join("");
}

/* Ouvre la fenêtre modale avec un formulaire.
   - titre : texte en haut
   - contenu : HTML des champs (<label>…)
   - valider(valeurs) : appelée à l'enregistrement ; renvoyer false pour garder la fenêtre ouverte
   - supprimer() : facultatif, affiche un bouton « Supprimer »
   - messageSuppression : facultatif, question posée avant de supprimer
   Renvoie l'élément <form> (pour ajouter des comportements). */
function ouvrirModale({ titre, contenu, valider, supprimer, messageSuppression }) {
  const dlg = document.getElementById("modale");
  dlg.innerHTML = `
    <form class="formulaire">
      <h2>${echapper(titre)}</h2>
      ${contenu}
      <div class="boutons">
        ${supprimer ? `<button type="button" class="btn danger" data-action="supprimer">Supprimer</button>` : ""}
        <span class="espace"></span>
        <button type="button" class="btn" data-action="annuler">Annuler</button>
        <button type="submit" class="btn principal">Enregistrer</button>
      </div>
    </form>`;
  const form = dlg.querySelector("form");
  form.onsubmit = e => {
    e.preventDefault();
    const valeurs = Object.fromEntries(new FormData(form));
    if (valider(valeurs) !== false) dlg.close();
  };
  form.querySelector("[data-action=annuler]").onclick = () => dlg.close();
  if (supprimer) {
    form.querySelector("[data-action=supprimer]").onclick = () => {
      if (confirm(messageSuppression || "Supprimer définitivement ?")) { supprimer(); dlg.close(); }
    };
  }
  dlg.showModal();
  return form;
}

/* ---------- Les onglets (chaque onglet a son propre fichier js/…) ---------- */

const ONGLETS = {
  // aujourdhui : voir js/aujourdhui.js
  // horaire : voir js/horaire.js
  // devoirs : voir js/devoirs.js
  // moyennes : voir js/moyennes.js
  // matieres : voir js/matieres.js
};

/* ---------- Navigation ---------- */

let ongletActif = "aujourdhui";

/* Pastille rouge sur l'onglet Devoirs : devoirs non faits pour demain ou en retard */
function majBadges() {
  const n = D.devoirs.filter(d => !d.fait && ecartJours(d.dateRendu) <= 1).length;
  const bouton = document.querySelector('[data-onglet="devoirs"]');
  let badge = bouton.querySelector(".badge-onglet");
  if (!badge) {
    badge = document.createElement("span");
    badge.className = "badge-onglet";
    bouton.append(badge);
  }
  badge.textContent = n;
  badge.hidden = n === 0;
}

/* Redessine l'onglet actif (après une modification des données) */
function rafraichir() {
  majBadges();
  elActions.innerHTML = "";
  elVue.onclick = null;            // chaque onglet installe ses propres clics
  ONGLETS[ongletActif].afficher();
}

function ouvrirOnglet(nom) {
  if (!ONGLETS[nom]) nom = "aujourdhui";
  ongletActif = nom;
  const onglet = ONGLETS[nom];

  // Met en surbrillance le bouton de l'onglet actif
  document.querySelectorAll("#onglets button").forEach(b =>
    b.classList.toggle("actif", b.dataset.onglet === nom));

  elTitre.textContent = onglet.titre;
  rafraichir();
  window.scrollTo(0, 0);

  // Retient le dernier onglet ouvert (pratique si on recharge la page)
  history.replaceState(null, "", "#" + nom);
}

document.getElementById("onglets").addEventListener("click", e => {
  const bouton = e.target.closest("button[data-onglet]");
  if (bouton) ouvrirOnglet(bouton.dataset.onglet);
});
