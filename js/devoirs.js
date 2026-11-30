/* =========================================================
   devoirs.js – onglet Devoirs
   - Devoirs groupés par échéance (en retard en rouge)
   - Le rond à gauche coche / décoche « fait »
   - Toucher un devoir pour le modifier ; « + » pour en ajouter
   Les évaluations sont dans js/evaluations.js
   ========================================================= */

/* État de l'onglet */
const etatDevoirs = {
  vue: "devoirs",       // "devoirs" ou "evaluations"
  voirFaits: false,     // afficher la section des devoirs déjà faits
};

/* Date (AAAA-MM-JJ) du prochain cours d'une matière, à partir de demain.
   Sert à proposer automatiquement la date de rendu. */
function prochainCours(matiereId) {
  const jours = new Set(D.horaire.cours.filter(c => c.matiereId === matiereId).map(c => c.jour));
  for (let n = 1; n <= 90; n++) {
    const iso = aujourdhuiISO(n);
    // On saute les week-ends et les vacances
    if (jourDeCours(iso) && jours.has(numeroJour(dateDepuisISO(iso)))) return iso;
  }
  return null;   // matière sans cours dans l'horaire
}

/* Dans quel groupe ranger un devoir non fait ? */
function groupeDevoir(d) {
  const n = ecartJours(d.dateRendu);
  if (n < 0) return "retard";
  if (n === 0) return "aujourdhui";
  if (n === 1) return "demain";
  if (n <= 7) return "semaine";
  return "plusTard";
}

const GROUPES_DEVOIRS = [
  ["retard", "En retard"],
  ["aujourdhui", "Pour aujourd'hui"],
  ["demain", "Pour demain"],
  ["semaine", "Dans les 7 jours"],
  ["plusTard", "Plus tard"],
];

/* ---------- Affichage d'un devoir ---------- */

function ligneDevoir(d) {
  const m = matiere(d.matiereId);
  const retard = !d.fait && ecartJours(d.dateRendu) < 0;
  return `
    <div class="ligne devoir ${d.fait ? "fait" : ""} ${retard ? "retard" : ""}" data-devoir="${d.id}" style="--couleur:${m.couleur}">
      <!-- Rond à cocher, de la couleur de la matière -->
      <button class="case" data-fait="${d.id}" aria-label="${d.fait ? "Marquer comme pas fait" : "Marquer comme fait"}">
        ${d.fait ? "✓" : ""}
      </button>
      <div class="infos">
        <div class="titre">${echapper(d.description)}</div>
        <div class="sous-titre">${m.icone} ${echapper(m.nom)}</div>
      </div>
      <div class="droite">
        <div class="date-rendu">${dateCourte(d.dateRendu)}</div>
        ${d.fait ? "" : `<div class="relatif">${dateRelative(d.dateRendu)}</div>`}
      </div>
    </div>`;
}

function vueDevoirs() {
  const aFaire = D.devoirs.filter(d => !d.fait)
    .sort((a, b) => a.dateRendu.localeCompare(b.dateRendu));
  const faits = D.devoirs.filter(d => d.fait)
    .sort((a, b) => b.dateRendu.localeCompare(a.dateRendu));   // les plus récents d'abord

  let html = "";
  for (const [cle, titre] of GROUPES_DEVOIRS) {
    const liste = aFaire.filter(d => groupeDevoir(d) === cle);
    if (!liste.length) continue;
    html += `
      <p class="section-titre ${cle === "retard" ? "rouge" : ""}">${titre} · ${liste.length}</p>
      <div class="liste">${liste.map(ligneDevoir).join("")}</div>`;
  }
  if (!aFaire.length) {
    html += `<div class="liste"><p class="vide">${D.devoirs.length
      ? "Tout est fait, bravo ! 🎉"
      : "Aucun devoir. Touche « + » pour en ajouter un."}</p></div>`;
  }

  // Devoirs faits : repliés par défaut
  if (faits.length) {
    html += `
      <button class="lien-section" data-voir-faits>
        ${etatDevoirs.voirFaits ? "Masquer" : "Afficher"} les devoirs faits (${faits.length})
      </button>
      ${etatDevoirs.voirFaits ? `<div class="liste">${faits.map(ligneDevoir).join("")}</div>` : ""}`;
  }
  return html;
}

/* ---------- Formulaire d'ajout / modification ---------- */

function formulaireDevoir(devoir) {
  const nouveau = !devoir;
  // Matière par défaut : celle du cours en cours ou du dernier cours du jour
  const matiereDefaut = matiereDuMoment() || D.matieres[0]?.id;
  const d = devoir || {
    matiereId: matiereDefaut, description: "",
    dateRendu: prochainCours(matiereDefaut) || aujourdhuiISO(1),
  };
  let dateChoisieAMain = !nouveau;   // si on a choisi la date soi-même, on ne la change plus

  const form = ouvrirModale({
    titre: nouveau ? "Nouveau devoir" : "Modifier le devoir",
    contenu: `
      <label>Matière <select name="matiereId">${optionsMatieres(d.matiereId)}</select></label>
      <label>À faire <textarea name="description" rows="3" required
        placeholder="ex. Exercices 4 à 7 p. 52">${echapper(d.description)}</textarea></label>
      <label>Pour le <input type="date" name="dateRendu" value="${d.dateRendu}" required></label>
      <div class="raccourcis" id="raccourcis-date"></div>`,
    valider(v) {
      const valeurs = { matiereId: v.matiereId, description: v.description.trim(), dateRendu: v.dateRendu };
      if (!valeurs.description) return false;
      if (nouveau) D.devoirs.push({ id: nouvelId(), fait: false, ...valeurs });
      else Object.assign(devoir, valeurs);
      sauver();
      rafraichir();
    },
    supprimer: nouveau ? null : () => {
      D.devoirs = D.devoirs.filter(x => x !== devoir);
      sauver();
      rafraichir();
    },
  });

  const champDate = form.elements.dateRendu;

  // Boutons rapides : prochain cours, demain, dans une semaine
  function majRaccourcis() {
    const prochain = prochainCours(form.elements.matiereId.value);
    const choix = [
      prochain && ["Prochain cours", prochain],
      ["Demain", aujourdhuiISO(1)],
      ["Dans 1 semaine", aujourdhuiISO(7)],
    ].filter((c, i, tous) => c && tous.findIndex(x => x && x[1] === c[1]) === i);   // pas de doublon de date
    form.querySelector("#raccourcis-date").innerHTML = choix.map(([nom, iso]) => `
      <button type="button" data-date="${iso}" class="${iso === champDate.value ? "choisi" : ""}">
        ${nom}<small>${dateCourte(iso)}</small>
      </button>`).join("");
  }

  form.querySelector("#raccourcis-date").onclick = e => {
    const b = e.target.closest("[data-date]");
    if (!b) return;
    champDate.value = b.dataset.date;
    dateChoisieAMain = true;
    majRaccourcis();
  };
  champDate.oninput = () => { dateChoisieAMain = true; majRaccourcis(); };

  // Changer de matière propose la date de son prochain cours
  form.elements.matiereId.onchange = () => {
    const prochain = prochainCours(form.elements.matiereId.value);
    if (!dateChoisieAMain && prochain) champDate.value = prochain;
    majRaccourcis();
  };
  majRaccourcis();
  if (nouveau) form.elements.description.focus();
}

/* Matière du cours en cours (ou du dernier cours terminé aujourd'hui) :
   pratique pour noter un devoir juste à la fin d'un cours */
function matiereDuMoment() {
  const maintenant = minutesMaintenant();
  const dejaCommences = coursDuJour(numeroJour()).filter(c => minutes(c.debut) <= maintenant);
  return dejaCommences.length ? dejaCommences[dejaCommences.length - 1].matiereId : null;
}

/* ---------- Déclaration de l'onglet ---------- */

ONGLETS.devoirs = {
  titre: "Devoirs",
  afficher() {
    elActions.innerHTML = `<button class="bouton-rond" aria-label="Ajouter">+</button>`;
    // « + » ajoute un devoir ou une évaluation selon la vue affichée
    elActions.firstChild.onclick = () =>
      etatDevoirs.vue === "devoirs" ? formulaireDevoir() : formulaireEvaluation();

    const vue = etatDevoirs.vue;
    elVue.innerHTML = `
      <div class="segments">
        <button data-vue="devoirs" class="${vue === "devoirs" ? "actif" : ""}">Devoirs</button>
        <button data-vue="evaluations" class="${vue === "evaluations" ? "actif" : ""}">Évaluations</button>
      </div>
      ${vue === "devoirs"
        ? vueDevoirs()
        : vueEvaluations()}`;

    elVue.onclick = e => {
      const el = e.target.closest("[data-vue], [data-fait], [data-voir-faits], [data-devoir], [data-evaluation], [data-voir-passees]");
      if (!el) return;
      if (el.dataset.vue) {
        etatDevoirs.vue = el.dataset.vue;
      } else if (el.dataset.fait) {
        // Cocher / décocher (le clic ne va pas jusqu'à la ligne)
        const d = D.devoirs.find(x => x.id === el.dataset.fait);
        d.fait = !d.fait;
        sauver();
      } else if ("voirFaits" in el.dataset) {
        etatDevoirs.voirFaits = !etatDevoirs.voirFaits;
      } else if ("voirPassees" in el.dataset) {
        etatEvaluations.voirPassees = !etatEvaluations.voirPassees;
      } else if (el.dataset.evaluation) {
        return formulaireEvaluation(D.evaluations.find(x => x.id === el.dataset.evaluation));
      } else if (el.dataset.devoir) {
        return formulaireDevoir(D.devoirs.find(x => x.id === el.dataset.devoir));
      }
      rafraichir();
    };
  },
};
