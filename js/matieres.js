/* =========================================================
   matieres.js – onglet Matières
   Liste des matières ; toucher une matière pour modifier
   son nom, sa couleur, son icône et son prof.
   « + » ajoute une matière.
   ========================================================= */

/* Couleurs proposées (on peut aussi choisir n'importe quelle couleur) */
const COULEURS_PROPOSEES = [
  "#ff6b6b", "#f06595", "#cc5de8", "#845ef7", "#5c7cfa", "#339af0", "#4dabf7",
  "#22b8cf", "#20c997", "#51cf66", "#40c057", "#94d82d", "#fcc419", "#fd7e14",
  "#e8590c", "#a0522d", "#868e96", "#343a40",
];

/* Icônes proposées (on peut aussi taper n'importe quel emoji) */
const ICONES_PROPOSEES = [
  "📖", "✍️", "📐", "➗", "🧮", "🧬", "🌿", "🔬", "⚛️", "🧪", "🌍", "🗺️",
  "🏛️", "📜", "🇫🇷", "🇩🇪", "🇬🇧", "🇮🇹", "🇪🇸", "🎨", "🎵", "🎭", "💭", "🦉",
  "💻", "📊", "⚖️", "🏃", "⚽", "🧑‍🏫", "⭐", "📚",
];

/* Combien de fois une matière est utilisée (pour l'affichage et la suppression) */
function utilisationMatiere(id) {
  return {
    cours: D.horaire.cours.filter(c => c.matiereId === id).length,
    devoirs: D.devoirs.filter(d => d.matiereId === id).length,
    evaluations: D.evaluations.filter(e => e.matiereId === id).length,
    notes: D.evaluations.filter(e => e.matiereId === id && aNote(e)).length,
  };
}

/* ---------- Formulaire d'ajout / modification ---------- */

function formulaireMatiere(m) {
  const nouvelle = !m;
  const v = m || { nom: "", couleur: COULEURS_PROPOSEES[0], icone: "📚", prof: "" };

  // Le message de suppression précise ce qui sera supprimé avec la matière
  let message = "Supprimer cette matière ?";
  if (!nouvelle) {
    const u = utilisationMatiere(m.id);
    const liste = [
      u.cours && `${u.cours} période(s) de l'horaire`,
      u.devoirs && `${u.devoirs} devoir(s)`,
      u.evaluations && `${u.evaluations} évaluation(s)${u.notes ? ` dont ${u.notes} avec note` : ""}`,
    ].filter(Boolean);
    if (liste.length) message = `Supprimer « ${m.nom} » ?\n\nSeront aussi supprimés : ${liste.join(", ")}.`;
  }

  const form = ouvrirModale({
    titre: nouvelle ? "Nouvelle matière" : "Modifier la matière",
    messageSuppression: message,
    contenu: `
      <!-- Aperçu en direct du rond -->
      <div class="apercu-matiere">
        <span class="pastille grande" id="apercu-pastille"></span>
      </div>
      <label>Nom <input name="nom" value="${echapper(v.nom)}" required maxlength="40" autocomplete="off"></label>
      <label>Prof <input name="prof" value="${echapper(v.prof)}" placeholder="ex. Mme Dupont" autocomplete="off"></label>

      <fieldset>
        <legend>Couleur</legend>
        <div class="choix-couleurs">
          ${COULEURS_PROPOSEES.map(c => `
            <button type="button" class="pastille-couleur" data-couleur="${c}" style="background:${c}"
              aria-label="Couleur ${c}"></button>`).join("")}
          <!-- Sélecteur libre : n'importe quelle couleur -->
          <input type="color" name="couleur" value="${v.couleur}" aria-label="Autre couleur" title="Autre couleur">
        </div>
      </fieldset>

      <fieldset>
        <legend>Icône</legend>
        <div class="choix-icones">
          ${ICONES_PROPOSEES.map(i => `<button type="button" data-icone="${i}">${i}</button>`).join("")}
        </div>
        <label class="icone-libre">Ou tape un emoji
          <input name="icone" value="${echapper(v.icone)}" maxlength="8" autocomplete="off">
        </label>
      </fieldset>`,
    valider(val) {
      const nom = val.nom.trim();
      if (!nom) return false;
      // Pas deux matières avec le même nom
      if (D.matieres.some(x => x !== m && x.nom.toLowerCase() === nom.toLowerCase())) {
        alert("Une matière porte déjà ce nom.");
        return false;
      }
      const valeurs = { nom, prof: val.prof.trim(), couleur: val.couleur, icone: val.icone.trim() || "📚" };
      if (nouvelle) D.matieres.push({ id: nouvelId(), ...valeurs });
      else Object.assign(m, valeurs);
      sauver();
      rafraichir();
    },
    supprimer: nouvelle ? null : () => {
      // On supprime la matière et tout ce qui l'utilise
      const garder = x => x.matiereId !== m.id;
      D.matieres = D.matieres.filter(x => x !== m);
      D.horaire.cours = D.horaire.cours.filter(garder);
      D.devoirs = D.devoirs.filter(garder);
      D.evaluations = D.evaluations.filter(garder);
      sauver();
      rafraichir();
    },
  });

  // ---- Comportements du formulaire ----
  const champCouleur = form.elements.couleur;
  const champIcone = form.elements.icone;

  // Met à jour l'aperçu et la sélection visible
  function majApercu() {
    form.querySelector("#apercu-pastille").outerHTML =
      pastille({ couleur: champCouleur.value, icone: champIcone.value || "📚" })
        .replace('class="pastille"', 'class="pastille grande" id="apercu-pastille"');
    form.querySelectorAll("[data-couleur]").forEach(b =>
      b.classList.toggle("choisi", b.dataset.couleur.toLowerCase() === champCouleur.value.toLowerCase()));
    form.querySelectorAll("[data-icone]").forEach(b =>
      b.classList.toggle("choisi", b.dataset.icone === champIcone.value));
  }

  form.querySelector(".choix-couleurs").addEventListener("click", e => {
    const b = e.target.closest("[data-couleur]");
    if (b) { champCouleur.value = b.dataset.couleur; majApercu(); }
  });
  form.querySelector(".choix-icones").addEventListener("click", e => {
    const b = e.target.closest("[data-icone]");
    if (b) { champIcone.value = b.dataset.icone; majApercu(); }
  });
  champCouleur.addEventListener("input", majApercu);
  champIcone.addEventListener("input", majApercu);
  majApercu();
}

/* ---------- Déclaration de l'onglet ---------- */

ONGLETS.matieres = {
  titre: "Matières",
  afficher() {
    elActions.innerHTML = `<button class="bouton-rond" aria-label="Ajouter une matière">+</button>`;
    elActions.firstChild.onclick = () => formulaireMatiere();

    if (!D.matieres.length) {
      elVue.innerHTML = `<div class="liste"><p class="vide">Aucune matière. Touche « + » pour en ajouter.</p></div>
        ${sectionSauvegarde()}`;
      elVue.onclick = e => {
        if (e.target.closest("[data-exporter]")) exporterDonnees();
        if (e.target.closest("[data-importer]")) choisirFichierImport();
      };
      return;
    }

    elVue.innerHTML = `
      <div class="liste">
        ${D.matieres.map(m => {
          const periodes = utilisationMatiere(m.id).cours;
          return `
            <button class="ligne" data-matiere="${m.id}">
              ${pastille(m)}
              <div class="infos">
                <div class="titre">${echapper(m.nom)}</div>
                <div class="sous-titre">${m.prof ? echapper(m.prof) : `<span class="a-completer">Ajouter le prof</span>`}</div>
              </div>
              <span class="droite">${periodes ? `${periodes} pér./sem.` : ""}</span>
              <span class="chevron">›</span>
            </button>`;
        }).join("")}
      </div>
      <p class="note-bas">Touche une matière pour changer son nom, sa couleur, son icône ou son prof.</p>
      ${sectionVacances()}
      ${sectionSauvegarde()}`;

    elVue.onclick = e => {
      const el = e.target.closest("[data-matiere], [data-exporter], [data-importer], [data-vacances], [data-ajouter-vacances], [data-voir-vacances]");
      if (!el) return;
      if (clicVacances(el)) return;
      if ("exporter" in el.dataset) exporterDonnees();
      else if ("importer" in el.dataset) choisirFichierImport();
      else formulaireMatiere(D.matieres.find(m => m.id === el.dataset.matiere));
    };
  },
};
