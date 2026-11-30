/* =========================================================
   vacances.js – vacances scolaires et jours fériés
   - Pendant les vacances, l'écran Aujourd'hui n'affiche pas de cours
   - Les dates proposées (« prochain cours ») sautent les vacances
   - Liste modifiable dans l'onglet Matières → section Vacances
   ========================================================= */

/* La période de vacances qui contient cette date (AAAA-MM-JJ), ou null */
function enVacances(iso) {
  return (D.vacances || []).find(v => iso >= v.debut && iso <= v.fin) || null;
}

/* Vrai si c'est un jour de cours : du lundi au vendredi, hors vacances */
function jourDeCours(iso) {
  return numeroJour(dateDepuisISO(iso)) !== 0 && !enVacances(iso);
}

/* « 19 oct. → 23 oct. » ou « 10 sept. » pour un seul jour */
function periodeLisible(v) {
  const court = iso => dateDepuisISO(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "short" });
  return v.debut === v.fin ? court(v.debut) : `${court(v.debut)} → ${court(v.fin)}`;
}

/* État : afficher aussi les vacances passées ? */
const etatVacances = { voirPassees: false };

/* ---------- Section affichée dans l'onglet Matières ---------- */

function sectionVacances() {
  const aujourdhui = aujourdhuiISO();
  const toutes = [...(D.vacances || [])].sort((a, b) => a.debut.localeCompare(b.debut));
  const passees = toutes.filter(v => v.fin < aujourdhui);
  const visibles = etatVacances.voirPassees ? toutes : toutes.filter(v => v.fin >= aujourdhui);

  const lignes = visibles.map(v => {
    const enCours = aujourdhui >= v.debut && aujourdhui <= v.fin;
    const n = ecartJours(v.debut);
    let droite;
    if (enCours) droite = `<span class="badge">En cours</span>`;
    else if (v.fin < aujourdhui) droite = "passées";
    else droite = n === 1 ? "demain" : `dans ${n} j`;
    return `
      <button class="ligne ${v.fin < aujourdhui ? "fini" : ""}" data-vacances="${v.id}">
        <span class="pastille" style="background:color-mix(in srgb, #ff9500 15%, transparent)">🌴</span>
        <div class="infos">
          <div class="titre">${echapper(v.nom)}</div>
          <div class="sous-titre">${periodeLisible(v)}</div>
        </div>
        <span class="droite">${droite}</span>
        <span class="chevron">›</span>
      </button>`;
  }).join("");

  return `
    <p class="section-titre">Vacances scolaires</p>
    <div class="liste">
      ${lignes || `<p class="vide petit">Aucune vacance à venir enregistrée.</p>`}
      <button class="ligne" data-ajouter-vacances>
        <span class="pastille" style="background:color-mix(in srgb, var(--accent) 15%, transparent)">＋</span>
        <div class="infos"><div class="titre" style="color:var(--accent)">Ajouter des vacances ou un jour férié</div></div>
      </button>
    </div>
    ${passees.length ? `<button class="lien-section" data-voir-vacances>
      ${etatVacances.voirPassees ? "Masquer" : "Afficher"} les vacances passées (${passees.length})</button>` : ""}
    <p class="note-bas">Pendant ces jours, l'écran Aujourd'hui n'affiche pas de cours.
      Vérifie les dates sur ge.ch (« vacances scolaires ») et mets-les à jour chaque année.</p>`;
}

/* Gère les clics de la section ; renvoie true si le clic la concernait */
function clicVacances(el) {
  const d = el.dataset;
  if (d.vacances) formulaireVacances(D.vacances.find(v => v.id === d.vacances));
  else if ("ajouterVacances" in d) formulaireVacances();
  else if ("voirVacances" in d) { etatVacances.voirPassees = !etatVacances.voirPassees; rafraichir(); }
  else return false;
  return true;
}

/* ---------- Formulaire d'ajout / modification ---------- */

function formulaireVacances(vacances) {
  const nouvelles = !vacances;
  const v = vacances || { nom: "", debut: aujourdhuiISO(), fin: aujourdhuiISO() };

  const form = ouvrirModale({
    titre: nouvelles ? "Nouvelles vacances" : "Modifier les vacances",
    contenu: `
      <label>Nom <input name="nom" value="${echapper(v.nom)}" required placeholder="ex. Vacances de février" autocomplete="off"></label>
      <div class="deux">
        <label>Premier jour <input type="date" name="debut" value="${v.debut}" required></label>
        <label>Dernier jour <input type="date" name="fin" value="${v.fin}" required></label>
      </div>
      <p class="aide">Indique le premier et le dernier jour <b>sans cours</b> (les deux sont inclus).
        Pour un seul jour férié, mets la même date deux fois.</p>`,
    valider(val) {
      if (val.fin < val.debut) {
        alert("Le dernier jour doit être après le premier jour.");
        return false;
      }
      const valeurs = { nom: val.nom.trim(), debut: val.debut, fin: val.fin };
      if (nouvelles) D.vacances.push({ id: nouvelId(), ...valeurs });
      else Object.assign(vacances, valeurs);
      sauver();
      rafraichir();
    },
    supprimer: nouvelles ? null : () => {
      D.vacances = D.vacances.filter(x => x !== vacances);
      sauver();
      rafraichir();
    },
  });

  // Si on avance le premier jour après le dernier, on décale le dernier automatiquement
  form.elements.debut.onchange = () => {
    if (form.elements.fin.value < form.elements.debut.value) form.elements.fin.value = form.elements.debut.value;
  };
}
