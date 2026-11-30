/* =========================================================
   objectif.js – note visée
   Calcule la note minimale à obtenir à la prochaine évaluation
   pour que la moyenne de la matière (arrondie au demi-point,
   comme au bulletin) atteigne l'objectif.
   ========================================================= */

/* Objectif d'une matière : le sien, sinon l'objectif général (4 par défaut) */
function objectifMatiere(m) {
  return m.objectif ?? D.reglages.objectif ?? 4;
}

/* Prochaine évaluation sans note d'une matière (aujourd'hui ou plus tard), ou null */
function prochaineEvaluation(matiereId) {
  return D.evaluations
    .filter(e => e.matiereId === matiereId && ecartJours(e.date) >= 0 && !aNote(e))
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

/* Note nécessaire à une évaluation de pondération « coef »,
   en comptant les notes déjà obtenues dans le même semestre.
   Renvoie { statut, note } :
   - "facile"     : l'objectif est atteint même avec un 1
   - "possible"   : il faut au moins « note »
   - "impossible" : il faudrait plus que 6 (« note » = note théorique) */
function noteNecessaire(matiereId, semestre, coef, objectif) {
  const notes = evaluationsNotees(semestre).filter(e => e.matiereId === matiereId);
  const sommeCoefs = notes.reduce((s, e) => s + Number(e.coef), 0);
  const sommePoints = notes.reduce((s, e) => s + e.note * e.coef, 0);

  // Avec l'arrondi au demi-point, une moyenne exacte de 3,75 donne déjà 4 :
  // le seuil à atteindre est donc l'objectif moins 0,25
  const seuil = objectif - 0.25;
  const x = (seuil * (sommeCoefs + coef) - sommePoints) / coef;

  // Les notes vont par demi-point : on arrondit vers le haut (4,1 → 4,5)
  const note = Math.ceil(x * 2 - 1e-6) / 2;
  if (note <= 1) return { statut: "facile", note: 1 };
  if (note > 6) return { statut: "impossible", note };
  return { statut: "possible", note };
}

/* Calcul pour la prochaine évaluation d'une matière.
   S'il n'y en a pas de prévue, on imagine une épreuve (×2) ce semestre. */
function calculObjectif(m) {
  const ev = prochaineEvaluation(m.id);
  const coef = ev ? Number(ev.coef) : TYPES_EVALUATION.epreuve.coef;
  const semestre = semestreDe(ev ? ev.date : aujourdhuiISO());
  const objectif = objectifMatiere(m);
  return { ev, coef, objectif, ...noteNecessaire(m.id, semestre, coef, objectif) };
}

/* ---------- Affichage ---------- */

/* Petite étiquette pour une évaluation à venir (listes Évaluations et Aujourd'hui) */
function etiquetteObjectif(ev) {
  const m = matiere(ev.matiereId);
  if (!m.id) return "";
  const objectif = objectifMatiere(m);
  const r = noteNecessaire(m.id, semestreDe(ev.date), Number(ev.coef), objectif);
  if (r.statut === "facile") return `<span class="objectif-tag facile">🎯 ${noteLisible(objectif)} assuré</span>`;
  if (r.statut === "impossible") return `<span class="objectif-tag impossible">🎯 ${noteLisible(objectif)} hors d'atteinte</span>`;
  return `<span class="objectif-tag">🎯 ${noteLisible(r.note)} pour ${noteLisible(objectif)}</span>`;
}

/* Encadré dans le détail d'une matière (onglet Moyennes) */
function blocObjectif(m) {
  const c = calculObjectif(m);
  const quoi = c.ev
    ? `à ${c.ev.type === "oral" ? "l'oral" : c.ev.type === "recitation" ? "la récitation" : "l'épreuve"}
       du ${dateCourte(c.ev.date)} (${coefLisible(c.coef)})`
    : `à ta prochaine épreuve (${coefLisible(c.coef)})`;

  let message;
  if (c.statut === "facile") {
    message = `✅ Ton objectif est assuré ${quoi}, même avec un 1.`;
  } else if (c.statut === "impossible") {
    message = `Il faudrait ${noteLisible(c.note)} ${quoi} : impossible en une seule fois.
      Il faudra plusieurs bonnes notes pour remonter.`;
  } else {
    message = `Il te faut au moins <b class="note-visee">${noteLisible(c.note)}</b> ${quoi}.`;
  }

  return `
    <div class="bloc-objectif ${c.statut}">
      <button class="objectif-titre" data-objectif="${m.id}">
        🎯 Objectif : <b>${noteLisible(c.objectif)}</b>
        ${m.objectif == null ? `<small>(général)</small>` : ""}
        <span class="lien">modifier</span>
      </button>
      <p>${message}</p>
    </div>`;
}

/* Résumé court sous le nom de la matière (onglet Moyennes) */
function resumeObjectif(m, arrondie) {
  const c = calculObjectif(m);
  if (arrondie !== null && arrondie >= c.objectif && c.statut === "facile") return "";
  if (c.statut === "possible") return ` · 🎯 ${noteLisible(c.note)} pour ${noteLisible(c.objectif)}`;
  if (c.statut === "impossible") return ` · 🎯 ${noteLisible(c.objectif)} hors d'atteinte`;
  return "";
}

/* ---------- Formulaires ---------- */

const OBJECTIFS_POSSIBLES = [3.5, 4, 4.5, 5, 5.5, 6];

/* Objectif d'une matière (ou retour à l'objectif général) */
function formulaireObjectif(m) {
  const general = D.reglages.objectif ?? 4;
  ouvrirModale({
    titre: `Objectif en ${m.nom}`,
    contenu: `
      <label>Moyenne visée (au bulletin)
        <select name="objectif">
          <option value="">Objectif général (${noteLisible(general)})</option>
          ${OBJECTIFS_POSSIBLES.map(o =>
            `<option value="${o}" ${m.objectif === o ? "selected" : ""}>${noteLisible(o)}</option>`).join("")}
        </select>
      </label>
      <label>Objectif général (toutes les matières)
        <select name="general">
          ${OBJECTIFS_POSSIBLES.map(o =>
            `<option value="${o}" ${general === o ? "selected" : ""}>${noteLisible(o)}</option>`).join("")}
        </select>
      </label>
      <p class="aide">L'app calcule la note à obtenir à la prochaine évaluation pour que ta moyenne,
        arrondie au demi-point, atteigne cet objectif.</p>`,
    valider(v) {
      if (v.objectif === "") delete m.objectif;
      else m.objectif = Number(v.objectif);
      D.reglages.objectif = Number(v.general);
      sauver();
      rafraichir();
    },
  });
}
