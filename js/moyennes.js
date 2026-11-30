/* =========================================================
   moyennes.js – onglet Moyennes (système suisse, notes de 1 à 6)
   - Les notes viennent des évaluations (avec leur pondération)
   - Moyenne par matière = moyenne pondérée, arrondie au demi-point
   - Moyenne générale = moyenne des moyennes EXACTES des matières
     (non arrondies), chaque matière comptant autant
   - Matières sous 4 en rouge
   - Choix de la période : 1er semestre, 2e semestre ou année
   ========================================================= */

/* ---------- Calculs ---------- */

/* Semestre (1 ou 2) d'une date AAAA-MM-JJ */
function semestreDe(iso) {
  return iso >= D.reglages.debutSemestre2 ? 2 : 1;
}

/* Moyenne pondérée : Σ(note × coef) / Σ(coef). null s'il n'y a pas de note */
function moyennePonderee(evaluations) {
  const sommeCoefs = evaluations.reduce((s, e) => s + Number(e.coef), 0);
  if (!sommeCoefs) return null;
  return evaluations.reduce((s, e) => s + e.note * e.coef, 0) / sommeCoefs;
}

/* Arrondi au demi-point : 4.24 → 4 ; 4.25 → 4.5 ; 4.74 → 4.5 ; 4.75 → 5
   (le petit arrondi à 1e-9 évite les erreurs de calcul des ordinateurs) */
function arrondiDemi(x) {
  return Math.round(Math.round(x * 1e9) / 1e9 * 2) / 2;
}

/* 4.7333 → « 4,73 » ; 4.5 → « 4,5 » (au plus 2 décimales) */
function nombreLisible(x) {
  return String(Math.round(x * 100) / 100).replace(".", ",");
}

/* Les notes de la période choisie */
function evaluationsNotees(periode) {
  return D.evaluations.filter(e =>
    aNote(e) && (periode === "annee" || semestreDe(e.date) === periode));
}

/* Calcule tout ce qu'il faut afficher pour une période */
function calculerMoyennes(periode) {
  const notees = evaluationsNotees(periode);
  const matieres = D.matieres.map(m => {
    const evs = notees.filter(e => e.matiereId === m.id).sort((a, b) => b.date.localeCompare(a.date));
    const exacte = moyennePonderee(evs);
    return { m, evs, exacte, arrondie: exacte === null ? null : arrondiDemi(exacte) };
  });
  const avecNotes = matieres.filter(x => x.exacte !== null);
  const generale = avecNotes.length
    ? avecNotes.reduce((s, x) => s + x.exacte, 0) / avecNotes.length
    : null;
  return { matieres, avecNotes, generale, nbNotes: notees.length };
}

/* ---------- État de l'onglet ---------- */

const etatMoyennes = {
  periode: null,      // 1, 2 ou "annee" (choisi au premier affichage)
  ouverte: null,      // id de la matière dont on voit le détail
};

/* ---------- Affichage ---------- */

function ligneMatiereMoyenne({ m, evs, exacte, arrondie }) {
  const sous4 = arrondie !== null && arrondie < 4;
  const ouverte = etatMoyennes.ouverte === m.id;

  // Détail (quand on touche la matière) : toutes ses notes
  const detail = !ouverte ? "" : `
    <div class="detail-notes">
      ${evs.map(e => `
        <button class="note-ligne" data-evaluation="${e.id}">
          <span class="quand">${dateCourte(e.date)}</span>
          <span class="type-eval type-${e.type}">${nomType(e.type)}</span>
          <span class="chapitre">${echapper(e.chapitre)}</span>
          <span class="coef">${coefLisible(e.coef)}</span>
          <b class="${e.note < 4 ? "rouge" : ""}">${noteLisible(e.note)}</b>
        </button>`).join("")}
      ${exacte !== null ? `<p class="moyenne-exacte">Moyenne exacte : ${nombreLisible(exacte)}</p>` : ""}
      ${blocObjectif(m)}
      <button class="lien-section" data-ajouter-note="${m.id}">+ Ajouter une note en ${echapper(m.nom)}</button>
    </div>`;

  return `
    <button class="ligne ${sous4 ? "sous4" : ""}" data-matiere-moy="${m.id}">
      ${pastille(m)}
      <div class="infos">
        <div class="titre">${echapper(m.nom)}</div>
        <div class="sous-titre">${evs.length ? `${evs.length} note${evs.length > 1 ? "s" : ""}${resumeObjectif(m, arrondie)}` : "Pas encore de note"}</div>
      </div>
      <span class="moyenne ${sous4 ? "rouge" : ""}">${arrondie === null ? "–" : noteLisible(arrondie)}</span>
      <span class="chevron ${ouverte ? "ouvert" : ""}">›</span>
    </button>
    ${detail}`;
}

function vueMoyennes() {
  const p = etatMoyennes.periode;
  const { matieres, avecNotes, generale, nbNotes } = calculerMoyennes(p);
  const sous4 = avecNotes.filter(x => x.arrondie < 4);
  const sansNotes = matieres.filter(x => x.exacte === null);

  let html = `
    <div class="segments">
      <button data-periode="1" class="${p === 1 ? "actif" : ""}">1er semestre</button>
      <button data-periode="2" class="${p === 2 ? "actif" : ""}">2e semestre</button>
      <button data-periode="annee" class="${p === "annee" ? "actif" : ""}">Année</button>
    </div>

    <div class="carte-generale ${generale !== null && generale < 4 ? "insuffisante" : ""}">
      <div class="libelle">Moyenne générale</div>
      <div class="grande-note">${generale === null ? "–" : nombreLisible(generale)}</div>
      <div class="detail">${generale === null
        ? "Aucune note pour cette période"
        : `${avecNotes.length} matière${avecNotes.length > 1 ? "s" : ""} · ${nbNotes} note${nbNotes > 1 ? "s" : ""}`}</div>
      ${sous4.length ? `<div class="alerte">⚠️ ${sous4.length} matière${sous4.length > 1 ? "s" : ""} sous 4 :
        ${sous4.map(x => echapper(x.m.nom)).join(", ")}</div>` : ""}
    </div>`;

  if (avecNotes.length) {
    html += `<p class="section-titre">Par matière</p>
      <div class="liste">${avecNotes.map(ligneMatiereMoyenne).join("")}</div>`;
  }
  if (sansNotes.length) {
    html += `<p class="section-titre">Sans note</p>
      <div class="liste">${sansNotes.map(ligneMatiereMoyenne).join("")}</div>`;
  }

  html += `
    <p class="note-bas">
      Moyennes par matière arrondies au demi-point.<br>
      Moyenne générale calculée avec les moyennes exactes des matières.<br>
      2e semestre à partir du ${dateDepuisISO(D.reglages.debutSemestre2)
        .toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric" })}
      · <button class="lien" data-reglage-semestre>modifier</button>
    </p>`;
  return html;
}

/* Petit formulaire : date de début du 2e semestre */
function formulaireSemestre() {
  ouvrirModale({
    titre: "Début du 2e semestre",
    contenu: `
      <p class="aide">Les notes à partir de cette date comptent pour le 2e semestre.</p>
      <label>Date <input type="date" name="debut" value="${D.reglages.debutSemestre2}" required></label>`,
    valider(v) {
      D.reglages.debutSemestre2 = v.debut;
      sauver();
      rafraichir();
    },
  });
}

/* ---------- Déclaration de l'onglet ---------- */

ONGLETS.moyennes = {
  titre: "Moyennes",
  afficher() {
    if (etatMoyennes.periode === null) etatMoyennes.periode = semestreDe(aujourdhuiISO());

    // « + » : entrer directement une note (évaluation datée d'aujourd'hui)
    elActions.innerHTML = `<button class="bouton-rond" aria-label="Ajouter une note">+</button>`;
    elActions.firstChild.onclick = () => formulaireEvaluation(null, {
      matiereId: etatMoyennes.ouverte || D.matieres[0]?.id, date: aujourdhuiISO(),
    });

    elVue.innerHTML = vueMoyennes();

    elVue.onclick = e => {
      const el = e.target.closest("[data-periode], [data-matiere-moy], [data-evaluation], [data-ajouter-note], [data-reglage-semestre], [data-objectif]");
      if (!el) return;
      const d = el.dataset;
      if (d.periode) {
        etatMoyennes.periode = d.periode === "annee" ? "annee" : Number(d.periode);
      } else if (d.matiereMoy) {
        etatMoyennes.ouverte = etatMoyennes.ouverte === d.matiereMoy ? null : d.matiereMoy;
      } else if (d.evaluation) {
        return formulaireEvaluation(D.evaluations.find(x => x.id === d.evaluation));
      } else if (d.ajouterNote) {
        return formulaireEvaluation(null, { matiereId: d.ajouterNote, date: aujourdhuiISO() });
      } else if (d.objectif) {
        return formulaireObjectif(D.matieres.find(m => m.id === d.objectif));
      } else if ("reglageSemestre" in d) {
        return formulaireSemestre();
      }
      rafraichir();
    };
  },
};
