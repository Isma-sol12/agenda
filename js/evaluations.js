/* =========================================================
   evaluations.js – partie « Évaluations » de l'onglet Devoirs
   - Trois types : Épreuve, Récitation, Oral
   - Chaque évaluation a une pondération (coefficient)
   - Compte à rebours (« dans 3 jours »)
   - Une fois passée, on peut y entrer la note obtenue
     (elle servira au calcul des moyennes)
   ========================================================= */

/* Les types d'évaluation et leur pondération proposée par défaut
   (modifiable pour chaque évaluation dans le formulaire) */
const TYPES_EVALUATION = {
  epreuve:    { nom: "Épreuve",    coef: 2 },
  recitation: { nom: "Récitation", coef: 1 },
  oral:       { nom: "Oral",       coef: 1 },
};

/* Vrai si une note a été entrée pour cette évaluation */
function aNote(ev) {
  return ev.note !== null && ev.note !== undefined && ev.note !== "";
}

/* Nom du type (gère aussi les anciennes valeurs inconnues) */
function nomType(type) {
  return (TYPES_EVALUATION[type] || TYPES_EVALUATION.epreuve).nom;
}

/* « ×2 », « ×0,5 » */
function coefLisible(coef) {
  return "×" + String(coef).replace(".", ",");
}

/* Les notes possibles en Suisse : de 1 à 6, par demi-point */
const NOTES_POSSIBLES = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];

/* Note avec virgule : 4.5 → « 4,5 » */
function noteLisible(note) {
  return String(note).replace(".", ",");
}

/* État de la partie Évaluations */
const etatEvaluations = { voirPassees: false };

/* ---------- Affichage ---------- */

/* Pavé du compte à rebours à gauche de chaque évaluation à venir */
function compteARebours(iso) {
  const n = ecartJours(iso);
  // Couleur selon l'urgence : rouge ≤ 2 jours, orange ≤ 7 jours, sinon neutre
  const urgence = n <= 2 ? "urgent" : n <= 7 ? "bientot" : "";
  let haut, bas;
  if (n === 0) { haut = "Auj."; bas = ""; }
  else if (n === 1) { haut = "Dem."; bas = ""; }
  else { haut = n; bas = "jours"; }
  // « mot » : texte plus petit pour « Auj. » / « Dem. » (au lieu d'un chiffre)
  return `<div class="rebours ${urgence} ${bas ? "" : "mot"}"><b>${haut}</b>${bas ? `<span>${bas}</span>` : ""}</div>`;
}

function ligneEvaluation(ev) {
  const m = matiere(ev.matiereId);
  const passee = ecartJours(ev.date) < 0;


  // À droite : la note (passée) ou rien (à venir)
  let droite = "";
  if (passee) {
    droite = aNote(ev)
      ? `<span class="note ${ev.note < 4 ? "insuffisante" : ""}">${noteLisible(ev.note)}</span>`
      : `<span class="lien-note">+ Note</span>`;
  }

  return `
    <button class="ligne evaluation" data-evaluation="${ev.id}" style="--couleur:${m.couleur}">
      ${passee ? pastille(m) : compteARebours(ev.date)}
      <div class="infos">
        <div class="titre">${m.icone} ${echapper(m.nom)}</div>
        <div class="sous-titre">${echapper(ev.chapitre || "Sans précision")}</div>
        <div class="etiquettes">
          <span class="type-eval type-${ev.type}">${nomType(ev.type)}</span>
          <span class="coef">${coefLisible(ev.coef)}</span>
          <span class="quand">${dateCourte(ev.date)}${passee ? "" : " · " + dateRelative(ev.date)}</span>
          ${passee ? "" : etiquetteObjectif(ev)}
        </div>
      </div>
      ${droite}
    </button>`;
}

function vueEvaluations() {
  const tri = (a, b) => a.date.localeCompare(b.date);
  const aVenir = D.evaluations.filter(e => ecartJours(e.date) >= 0).sort(tri);
  const passees = D.evaluations.filter(e => ecartJours(e.date) < 0).sort(tri).reverse();
  const sansNote = passees.filter(e => !aNote(e));
  const avecNote = passees.filter(e => !sansNote.includes(e));

  let html = "";

  // 1. À venir
  if (aVenir.length) {
    html += `<p class="section-titre">À venir · ${aVenir.length}</p>
      <div class="liste">${aVenir.map(ligneEvaluation).join("")}</div>`;
  } else {
    html += `<div class="liste"><p class="vide">${D.evaluations.length
      ? "Aucune évaluation à venir 😌"
      : "Aucune évaluation. Touche « + » pour ajouter une épreuve, une récitation ou un oral."}</p></div>`;
  }

  // 2. Passées sans note : rappel pour entrer la note
  if (sansNote.length) {
    html += `<p class="section-titre">Note à entrer · ${sansNote.length}</p>
      <div class="liste">${sansNote.map(ligneEvaluation).join("")}</div>`;
  }

  // 3. Passées avec note : repliées par défaut
  if (avecNote.length) {
    html += `
      <button class="lien-section" data-voir-passees>
        ${etatEvaluations.voirPassees ? "Masquer" : "Afficher"} les évaluations notées (${avecNote.length})
      </button>
      ${etatEvaluations.voirPassees ? `<div class="liste">${avecNote.map(ligneEvaluation).join("")}</div>` : ""}`;
  }
  return html;
}

/* ---------- Formulaire d'ajout / modification ---------- */

/* preremplir : valeurs proposées pour une nouvelle évaluation
   (ex. depuis l'onglet Moyennes : { matiereId, date: aujourd'hui }) */
function formulaireEvaluation(evaluation, preremplir = {}) {
  const nouvelle = !evaluation;
  const matiereDefaut = D.matieres[0]?.id;
  const ev = evaluation || {
    matiereId: matiereDefaut, type: "epreuve", chapitre: "",
    date: prochainCours(matiereDefaut) || aujourdhuiISO(7),
    coef: TYPES_EVALUATION.epreuve.coef, note: null,
    ...preremplir,
  };
  let coefChoisiAMain = !nouvelle;   // si on a modifié la pondération, on ne la change plus

  const form = ouvrirModale({
    titre: nouvelle ? "Nouvelle évaluation" : "Modifier l'évaluation",
    contenu: `
      <!-- Choix du type, sous forme de contrôle segmenté -->
      <div class="segments choix-type">
        ${Object.entries(TYPES_EVALUATION).map(([cle, t]) => `
          <label class="${ev.type === cle ? "actif" : ""}">
            <input type="radio" name="type" value="${cle}" ${ev.type === cle ? "checked" : ""}>${t.nom}
          </label>`).join("")}
      </div>
      <label>Matière <select name="matiereId">${optionsMatieres(ev.matiereId)}</select></label>
      <label>Chapitre / sujet <input name="chapitre" value="${echapper(ev.chapitre)}"
        placeholder="ex. Chapitre 3 – Les fonctions" autocomplete="off"></label>
      <div class="deux">
        <label>Date <input type="date" name="date" value="${ev.date}" required></label>
        <label>Pondération <input type="number" name="coef" value="${ev.coef}" min="0.25" max="10" step="0.25"
          inputmode="decimal" required></label>
      </div>
      <fieldset>
        <legend>Note obtenue</legend>
        <!-- Boutons 1 · 1,5 · 2 … 6 (boutons radio déguisés) -->
        <div class="choix-notes">
          ${[null, ...NOTES_POSSIBLES,
             // une ancienne note qui n'est pas un demi-point (ex. 4,8) reste affichée pour ne pas la perdre
             ...(aNote(ev) && !NOTES_POSSIBLES.includes(Number(ev.note)) ? [Number(ev.note)] : [])]
            .map(n => `
            <label class="${n !== null && n < 4 ? "insuffisante" : ""}">
              <input type="radio" name="note" value="${n ?? ""}" ${(aNote(ev) ? Number(ev.note) : null) === n ? "checked" : ""}>
              <span>${n === null ? "—" : noteLisible(n)}</span>
            </label>`).join("")}
        </div>
        <p class="aide">« — » = pas encore de note (à remplir après l'évaluation).</p>
      </fieldset>`,
    valider(v) {
      const note = !v.note ? null : Number(v.note);
      const valeurs = {
        type: v.type, matiereId: v.matiereId, chapitre: v.chapitre.trim(),
        date: v.date, coef: Number(v.coef), note,
      };
      if (nouvelle) D.evaluations.push({ id: nouvelId(), ...valeurs });
      else Object.assign(evaluation, valeurs);
      // Dans l'onglet Moyennes : afficher le semestre et la matière de cette note
      if (ongletActif === "moyennes" && valeurs.note !== null) {
        if (etatMoyennes.periode !== "annee") etatMoyennes.periode = semestreDe(valeurs.date);
        etatMoyennes.ouverte = valeurs.matiereId;
      }
      sauver();
      rafraichir();
    },
    supprimer: nouvelle ? null : () => {
      D.evaluations = D.evaluations.filter(x => x !== evaluation);
      sauver();
      rafraichir();
    },
  });

  // Changer de type : met à jour le segment actif et la pondération proposée
  form.querySelector(".choix-type").onchange = e => {
    form.querySelectorAll(".choix-type label").forEach(l =>
      l.classList.toggle("actif", l.querySelector("input").checked));
    if (!coefChoisiAMain) form.elements.coef.value = TYPES_EVALUATION[e.target.value].coef;
  };
  form.elements.coef.oninput = () => { coefChoisiAMain = true; };

  // Changer de matière (nouvelle évaluation) : date = prochain cours de cette matière
  let dateChoisieAMain = !nouvelle || "date" in preremplir;
  form.elements.date.oninput = () => { dateChoisieAMain = true; };
  form.elements.matiereId.onchange = () => {
    const prochain = prochainCours(form.elements.matiereId.value);
    if (!dateChoisieAMain && prochain) form.elements.date.value = prochain;
  };
}
