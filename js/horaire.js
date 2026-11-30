/* =========================================================
   horaire.js – onglet Horaire
   Deux affichages : « Jour » (liste détaillée, idéal sur
   iPhone) et « Semaine » (grille lundi → vendredi).
   Toucher un cours permet de le modifier ; « + » en ajoute un.
   ========================================================= */

const JOURS = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const JOURS_COURTS = ["", "Lu", "Ma", "Me", "Je", "Ve"];
const PX_PAR_MINUTE = 1.15;   // hauteur des blocs dans la vue semaine

/* ---------- Utilitaires sur les heures ---------- */

/* « 08:15 » → 495 (minutes depuis minuit) */
function minutes(heure) {
  const [h, m] = heure.split(":").map(Number);
  return h * 60 + m;
}

/* « 08:15 » → « 8h15 » */
function heureLisible(heure) {
  return heure.replace(/^0/, "").replace(":", "h");
}

/* 90 → « 1 h 30 », 45 → « 45 min » */
function dureeLisible(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

/* Numéro du jour (1 = lundi … 5 = vendredi), ou 0 le week-end */
function numeroJour(date = new Date()) {
  const j = date.getDay();          // 0 = dimanche … 6 = samedi
  return j >= 1 && j <= 5 ? j : 0;
}

function minutesMaintenant() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/* ---------- Accès aux cours ---------- */

/* Les cours d'un jour, triés par heure de début */
function coursDuJour(jour) {
  return D.horaire.cours
    .filter(c => c.jour === jour)
    .sort((a, b) => minutes(a.debut) - minutes(b.debut));
}

/* Prof du cours, ou à défaut celui défini dans la matière */
function profDuCours(c) {
  return c.prof || matiere(c.matiereId).prof;
}

/* État de l'onglet (gardé en mémoire tant que l'app est ouverte) */
const etatHoraire = {
  mode: window.innerWidth >= 600 ? "semaine" : "jour",
  jour: numeroJour() || 1,          // le week-end, on montre lundi
};

/* ---------- Vue « Jour » ---------- */

function vueJour() {
  const j = etatHoraire.jour;
  const aujourdhui = numeroJour();

  // Sélecteur de jour : Lu Ma Me Je Ve
  const puces = [1, 2, 3, 4, 5].map(n => `
    <button data-jour="${n}" class="${n === j ? "actif" : ""} ${n === aujourdhui ? "aujourdhui" : ""}">
      ${JOURS_COURTS[n]}
    </button>`).join("");

  const liste = coursDuJour(j);
  let lignes = "";
  let finPrecedente = null;
  const maintenant = minutesMaintenant();

  for (const c of liste) {
    // Affiche les trous d'au moins 40 min (pause de midi, période libre)
    if (finPrecedente !== null && minutes(c.debut) - finPrecedente >= 40) {
      lignes += `<div class="ligne trou">Libre · ${dureeLisible(minutes(c.debut) - finPrecedente)}</div>`;
    }
    const m = matiere(c.matiereId);
    const enCours = j === aujourdhui && maintenant >= minutes(c.debut) && maintenant < minutes(c.fin);
    const details = [c.salle && `📍 ${echapper(c.salle)}`, echapper(profDuCours(c))].filter(Boolean).join(" · ");
    lignes += `
      <button class="ligne cours ${enCours ? "en-cours" : ""}" data-cours="${c.id}" style="--couleur:${m.couleur}">
        <div class="heures"><b>${heureLisible(c.debut)}</b><span>${heureLisible(c.fin)}</span></div>
        ${pastille(m)}
        <div class="infos">
          <div class="titre">${echapper(m.nom)}</div>
          <div class="sous-titre">${details}</div>
        </div>
        ${enCours ? `<span class="badge">En cours</span>` : ""}
      </button>`;
    finPrecedente = minutes(c.fin);
  }

  return `
    <div class="puces-jours">${puces}</div>
    <p class="section-titre">${JOURS[j]}${liste.length ? ` · ${liste.length} période${liste.length > 1 ? "s" : ""}` : ""}</p>
    <div class="liste">${lignes || `<p class="vide">Pas de cours ce jour-là 🎉</p>`}</div>`;
}

/* ---------- Vue « Semaine » ---------- */

function vueSemaine() {
  const tous = D.horaire.cours;
  if (!tous.length) return `<div class="liste"><p class="vide">Aucun cours. Touche « + » pour en ajouter.</p></div>`;

  // Plage horaire affichée : du premier début au dernier cours
  const debutJournee = Math.min(...tous.map(c => minutes(c.debut)));
  const finJournee = Math.max(...tous.map(c => minutes(c.fin)));
  const hauteur = (finJournee - debutJournee) * PX_PAR_MINUTE;
  const position = h => (minutes(h) - debutJournee) * PX_PAR_MINUTE;

  // Colonne de gauche : heures de début de chaque période utilisée
  const debuts = [...new Set(tous.map(c => c.debut))].sort();
  const heures = debuts.map(h =>
    `<span style="top:${position(h)}px">${heureLisible(h)}</span>`).join("");

  const aujourdhui = numeroJour();
  const colonnes = [1, 2, 3, 4, 5].map(j => `
    <div class="sem-col ${j === aujourdhui ? "aujourdhui" : ""}">
      <div class="sem-tete">${JOURS_COURTS[j]}</div>
      <div class="sem-corps" style="height:${hauteur}px">
        ${coursDuJour(j).map(c => {
          const m = matiere(c.matiereId);
          return `
            <button class="bloc" data-cours="${c.id}"
              style="top:${position(c.debut)}px; height:${(minutes(c.fin) - minutes(c.debut)) * PX_PAR_MINUTE - 2}px; --couleur:${m.couleur}">
              <b>${m.icone} ${echapper(m.nom)}</b>
              <small>${echapper(c.salle)}</small>
            </button>`;
        }).join("")}
      </div>
    </div>`).join("");

  return `
    <div class="semaine">
      <div class="sem-heures"><div class="sem-tete"></div><div class="sem-corps" style="height:${hauteur}px">${heures}</div></div>
      ${colonnes}
    </div>`;
}

/* ---------- Formulaire d'ajout / modification ---------- */

function formulaireCours(cours) {
  const nouveau = !cours;
  const c = cours || {
    jour: etatHoraire.jour, debut: PERIODES[0][0], fin: PERIODES[0][1],
    matiereId: D.matieres[0]?.id, salle: "", prof: "",
  };
  const profMatiere = matiere(c.matiereId).prof;

  const form = ouvrirModale({
    titre: nouveau ? "Nouveau cours" : "Modifier le cours",
    contenu: `
      <label>Matière <select name="matiereId">${optionsMatieres(c.matiereId)}</select></label>
      <div class="deux">
        <label>Jour <select name="jour">
          ${[1, 2, 3, 4, 5].map(j => `<option value="${j}" ${j === c.jour ? "selected" : ""}>${JOURS[j]}</option>`).join("")}
        </select></label>
        <label>Période <select name="periode">
          <option value="">—</option>
          ${PERIODES.map(([d, f], i) =>
            `<option value="${i}" ${d === c.debut ? "selected" : ""}>${i + 1}. ${heureLisible(d)}</option>`).join("")}
        </select></label>
      </div>
      <div class="deux">
        <label>Début <input type="time" name="debut" value="${c.debut}" required></label>
        <label>Fin <input type="time" name="fin" value="${c.fin}" required></label>
      </div>
      <label>Salle <input name="salle" value="${echapper(c.salle)}" placeholder="ex. A305" autocomplete="off"></label>
      <label>Prof <input name="prof" value="${echapper(c.prof)}"
        placeholder="${profMatiere ? echapper(profMatiere) + " (prof de la matière)" : "facultatif"}" autocomplete="off"></label>`,
    valider(v) {
      if (minutes(v.fin) <= minutes(v.debut)) {
        alert("L'heure de fin doit être après l'heure de début.");
        return false;
      }
      const valeurs = {
        matiereId: v.matiereId, jour: Number(v.jour), debut: v.debut, fin: v.fin,
        salle: v.salle.trim(), prof: v.prof.trim(),
      };
      if (nouveau) D.horaire.cours.push({ id: nouvelId(), ...valeurs });
      else Object.assign(cours, valeurs);
      etatHoraire.jour = valeurs.jour;
      sauver();
      rafraichir();
    },
    supprimer: nouveau ? null : () => {
      D.horaire.cours = D.horaire.cours.filter(x => x !== cours);
      sauver();
      rafraichir();
    },
  });

  // Choisir une période remplit automatiquement le début et la fin
  form.elements.periode.onchange = e => {
    const p = PERIODES[e.target.value];
    if (p) [form.elements.debut.value, form.elements.fin.value] = p;
  };
}

/* ---------- Déclaration de l'onglet ---------- */

ONGLETS.horaire = {
  titre: "Horaire",
  afficher() {
    elActions.innerHTML = `<button class="bouton-rond" aria-label="Ajouter un cours">+</button>`;
    elActions.firstChild.onclick = () => formulaireCours();

    const mode = etatHoraire.mode;
    elVue.innerHTML = `
      <div class="segments">
        <button data-mode="jour" class="${mode === "jour" ? "actif" : ""}">Jour</button>
        <button data-mode="semaine" class="${mode === "semaine" ? "actif" : ""}">Semaine</button>
      </div>
      ${mode === "jour" ? vueJour() : vueSemaine()}`;

    // Un seul gestionnaire de clics pour tout l'onglet
    elVue.onclick = e => {
      const el = e.target.closest("[data-mode], [data-jour], [data-cours]");
      if (!el) return;
      if (el.dataset.mode) etatHoraire.mode = el.dataset.mode;
      else if (el.dataset.jour) etatHoraire.jour = Number(el.dataset.jour);
      else if (el.dataset.cours) {
        return formulaireCours(D.horaire.cours.find(c => c.id === el.dataset.cours));
      }
      rafraichir();
    };
  },
};
