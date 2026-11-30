/* =========================================================
   aujourdhui.js – écran d'accueil « Aujourd'hui »
   1. Carte « En cours / Prochain cours »
   2. Les cours du jour (ou du prochain jour d'école)
   3. Les devoirs à rendre pour le prochain jour d'école (+ retards)
   4. Les prochaines évaluations (14 jours)
   ========================================================= */

const JOURS_EVALUATIONS = 14;   // horizon des « prochaines évaluations »

/* ---------- Utilitaires ---------- */

/* Décalage (en jours) jusqu'au prochain jour d'école, à partir de demain.
   Vendredi → 3 (lundi), samedi → 2… Les vacances sont sautées. */
function decalageProchainJourEcole() {
  for (let n = 1; n <= 90; n++) {
    if (jourDeCours(aujourdhuiISO(n))) return n;
  }
  return 1;
}

/* Nom du prochain jour d'école : « Demain », « Lundi » ou, s'il est loin, « lun. 11 janv. » */
function nomJourEcole(decalage) {
  if (decalage === 1) return "Demain";
  const iso = aujourdhuiISO(decalage);
  return decalage <= 6 ? JOURS[numeroJour(dateDepuisISO(iso))] : dateCourte(iso);
}

/* Regroupe les périodes qui se suivent pour la même matière et la même salle
   (ex. Français 8h15–9h00 + 9h05–9h50 → un bloc 8h15–9h50) */
function regrouperCours(liste) {
  const blocs = [];
  for (const c of liste) {
    const dernier = blocs[blocs.length - 1];
    if (dernier && dernier.matiereId === c.matiereId && dernier.salle === c.salle &&
        minutes(c.debut) - minutes(dernier.fin) <= 10) {
      dernier.fin = c.fin;
      dernier.periodes++;
    } else {
      blocs.push({ ...c, periodes: 1 });
    }
  }
  return blocs;
}

/* « dans 25 min », « dans 1 h 10 » */
function dansMinutes(n) {
  return n <= 0 ? "maintenant" : `dans ${dureeLisible(n)}`;
}

/* ---------- 1. Carte « En cours / Prochain cours » ---------- */

function carteMaintenant(blocs, estAujourdhui, nomJour) {
  const maintenant = minutesMaintenant();

  if (estAujourdhui) {
    const enCours = blocs.find(b => maintenant >= minutes(b.debut) && maintenant < minutes(b.fin));
    if (enCours) {
      const m = matiere(enCours.matiereId);
      const total = minutes(enCours.fin) - minutes(enCours.debut);
      const ecoule = maintenant - minutes(enCours.debut);
      return `
        <div class="carte-maintenant" style="--couleur:${m.couleur}">
          <div class="etiquette">En cours</div>
          <div class="ligne-carte">
            ${pastille(m)}
            <div class="infos">
              <div class="titre">${echapper(m.nom)}</div>
              <div class="sous-titre">📍 ${echapper(enCours.salle || "—")} · fin à ${heureLisible(enCours.fin)}</div>
            </div>
            <div class="reste"><b>${dureeLisible(total - ecoule)}</b><span>restantes</span></div>
          </div>
          <div class="progression"><div style="width:${Math.round(ecoule / total * 100)}%"></div></div>
        </div>`;
    }
    const prochain = blocs.find(b => minutes(b.debut) > maintenant);
    if (prochain) {
      const m = matiere(prochain.matiereId);
      return `
        <div class="carte-maintenant" style="--couleur:${m.couleur}">
          <div class="etiquette">Prochain cours · ${dansMinutes(minutes(prochain.debut) - maintenant)}</div>
          <div class="ligne-carte">
            ${pastille(m)}
            <div class="infos">
              <div class="titre">${echapper(m.nom)}</div>
              <div class="sous-titre">📍 ${echapper(prochain.salle || "—")} · à ${heureLisible(prochain.debut)}</div>
            </div>
          </div>
        </div>`;
    }
  }

  // Plus de cours aujourd'hui (vacances, week-end ou fin de journée)
  const vacances = enVacances(aujourdhuiISO());
  const weekend = !numeroJour();
  const premier = blocs[0];
  let titre;
  if (vacances) titre = `${echapper(vacances.nom)} 🌴<br><small>jusqu'au ${dateCourte(vacances.fin)}</small>`;
  else if (weekend) titre = "Bon week-end ! 😎";
  else titre = "Les cours sont finis pour aujourd'hui 🎉";
  return `
    <div class="carte-maintenant calme">
      <div class="titre">${titre}</div>
      ${premier ? `<div class="sous-titre">${nomJour} : premier cours à ${heureLisible(premier.debut)}
        (${echapper(matiere(premier.matiereId).nom)}, ${echapper(premier.salle || "—")})</div>` : ""}
    </div>`;
}

/* ---------- 2. Liste des cours ---------- */

function listeCours(blocs, estAujourdhui) {
  if (!blocs.length) return `<div class="liste"><p class="vide">Pas de cours.</p></div>`;
  const maintenant = minutesMaintenant();
  return `<div class="liste">${blocs.map(b => {
    const m = matiere(b.matiereId);
    const fini = estAujourdhui && maintenant >= minutes(b.fin);
    const enCours = estAujourdhui && !fini && maintenant >= minutes(b.debut);
    const prof = profDuCours(b);
    return `
      <div class="ligne cours compact ${fini ? "fini" : ""} ${enCours ? "en-cours" : ""}" style="--couleur:${m.couleur}">
        <div class="heures"><b>${heureLisible(b.debut)}</b><span>${heureLisible(b.fin)}</span></div>
        <div class="infos">
          <div class="titre">${m.icone} ${echapper(m.nom)}</div>
          <div class="sous-titre">${[prof && echapper(prof), b.periodes > 1 ? `${b.periodes} périodes` : ""].filter(Boolean).join(" · ")}</div>
        </div>
        <span class="salle">${echapper(b.salle)}</span>
      </div>`;
  }).join("")}</div>`;
}

/* ---------- Écran complet ---------- */

function vueAujourdhui() {
  const aujourdhui = numeroJour();
  const maintenant = minutesMaintenant();

  // Quel jour montrer ? Aujourd'hui tant qu'il reste des cours, sinon le prochain jour d'école
  const coursAuj = jourDeCours(aujourdhuiISO()) ? regrouperCours(coursDuJour(aujourdhui)) : [];
  const resteDesCours = coursAuj.some(b => minutes(b.fin) > maintenant);
  const decalage = decalageProchainJourEcole();
  const jourSuivant = numeroJour(dateDepuisISO(aujourdhuiISO(decalage)));
  const estAujourdhui = resteDesCours;
  const blocs = estAujourdhui ? coursAuj : regrouperCours(coursDuJour(jourSuivant));
  const nomJourSuivant = nomJourEcole(decalage);

  // Devoirs : en retard + ceux pour le prochain jour d'école (et ceux d'aujourd'hui, si on est le matin)
  const dateDevoirs = aujourdhuiISO(decalage);
  const devoirs = D.devoirs.filter(d => !d.fait &&
    (d.dateRendu <= dateDevoirs))
    .sort((a, b) => a.dateRendu.localeCompare(b.dateRendu));
  const nomDevoirs = decalage <= 6 ? nomJourSuivant.toLowerCase() : `le ${nomJourSuivant}`;

  // Évaluations des 14 prochains jours
  const evaluations = D.evaluations
    .filter(e => { const n = ecartJours(e.date); return n >= 0 && n <= JOURS_EVALUATIONS; })
    .sort((a, b) => a.date.localeCompare(b.date));
  const sansNote = D.evaluations.filter(e => ecartJours(e.date) < 0 && !aNote(e)).length;

  const dateDuJour = new Date().toLocaleDateString("fr-CH", { weekday: "long", day: "numeric", month: "long" });

  return `
    <p class="date-du-jour">${dateDuJour}</p>

    ${carteMaintenant(blocs, estAujourdhui, nomJourSuivant)}

    <p class="section-titre">${estAujourdhui ? "Mes cours aujourd'hui" : `Mes cours · ${decalage <= 6 ? nomJourSuivant.toLowerCase() : nomJourSuivant}`}</p>
    ${listeCours(blocs, estAujourdhui)}

    <p class="section-titre">Devoirs pour ${nomDevoirs}${devoirs.length ? ` · ${devoirs.length}` : ""}</p>
    ${devoirs.length
      ? `<div class="liste">${devoirs.map(ligneDevoir).join("")}</div>`
      : `<div class="liste"><p class="vide petit">Rien à rendre pour ${nomDevoirs} ✅</p></div>`}
    <button class="lien-section" data-aller="devoirs" data-vue-devoirs="devoirs">Tous les devoirs ›</button>

    <p class="section-titre">Prochaines évaluations${evaluations.length ? ` · ${evaluations.length}` : ""}</p>
    ${evaluations.length
      ? `<div class="liste">${evaluations.map(ligneEvaluation).join("")}</div>`
      : `<div class="liste"><p class="vide petit">Aucune évaluation dans les ${JOURS_EVALUATIONS} prochains jours</p></div>`}
    ${sansNote ? `<button class="lien-section" data-aller="devoirs" data-vue-devoirs="evaluations">
      📝 ${sansNote} note${sansNote > 1 ? "s" : ""} à entrer ›</button>` : ""}`;
}

/* ---------- Déclaration de l'onglet ---------- */

ONGLETS.aujourdhui = {
  titre: "Aujourd'hui",
  afficher() {
    // « + » : ajouter rapidement un devoir
    elActions.innerHTML = `<button class="bouton-rond" aria-label="Ajouter un devoir">+</button>`;
    elActions.firstChild.onclick = () => formulaireDevoir();

    elVue.innerHTML = vueAujourdhui();

    elVue.onclick = e => {
      const el = e.target.closest("[data-fait], [data-devoir], [data-evaluation], [data-aller]");
      if (!el) return;
      const d = el.dataset;
      if (d.fait) {
        const devoir = D.devoirs.find(x => x.id === d.fait);
        devoir.fait = !devoir.fait;
        sauver();
        rafraichir();
      } else if (d.devoir) {
        formulaireDevoir(D.devoirs.find(x => x.id === d.devoir));
      } else if (d.evaluation) {
        formulaireEvaluation(D.evaluations.find(x => x.id === d.evaluation));
      } else if (d.aller) {
        etatDevoirs.vue = d.vueDevoirs;
        ouvrirOnglet(d.aller);
      }
    };
  },
};
