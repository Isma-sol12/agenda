/* =========================================================
   sauvegarde.js – exporter / importer toutes les données
   dans un fichier JSON (affiché en bas de l'onglet Matières)
   ========================================================= */

const NOM_APPLICATION = "agenda-chavanne";

/* ---------- Exporter ---------- */

async function exporterDonnees() {
  // Le fichier contient un petit en-tête + toutes les données
  const contenu = JSON.stringify({
    application: NOM_APPLICATION,
    exporteLe: new Date().toISOString(),
    donnees: D,
  }, null, 2);
  const nomFichier = `agenda-${aujourdhuiISO()}.json`;
  const fichier = new File([contenu], nomFichier, { type: "application/json" });

  // Sur iPhone : menu de partage (« Enregistrer dans Fichiers », AirDrop, e-mail…)
  const ecranTactile = matchMedia("(pointer: coarse)").matches;
  if (ecranTactile && navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: "Sauvegarde de mon agenda" });
    } catch (erreur) {
      if (erreur.name === "AbortError") return;   // partage annulé : on ne note pas la sauvegarde
      return telecharger(fichier);
    }
  } else {
    // Sur PC : téléchargement classique (dossier « Téléchargements »)
    telecharger(fichier);
  }

  D.reglages.derniereSauvegarde = aujourdhuiISO();
  sauver();
  rafraichir();
}

/* Déclenche le téléchargement d'un fichier */
function telecharger(fichier) {
  const url = URL.createObjectURL(fichier);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = fichier.name;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ---------- Importer ---------- */

/* Ouvre le sélecteur de fichier */
function choisirFichierImport() {
  const champ = document.createElement("input");
  champ.type = "file";
  champ.accept = ".json,application/json";
  champ.onchange = () => champ.files[0] && importerFichier(champ.files[0]);
  champ.click();
}

/* Vérifie que l'objet ressemble bien à des données de l'agenda */
function donneesValides(d) {
  return d && Array.isArray(d.matieres) && d.horaire && Array.isArray(d.horaire.cours) &&
    Array.isArray(d.devoirs) && Array.isArray(d.evaluations);
}

async function importerFichier(fichier) {
  let objet;
  try {
    objet = JSON.parse(await fichier.text());
  } catch {
    alert("Ce fichier n'est pas un fichier JSON valide.");
    return;
  }
  // Accepte le format exporté par l'app ({ application, donnees }) ou les données seules
  const donnees = objet && objet.application === NOM_APPLICATION ? objet.donnees : objet;
  if (!donneesValides(donnees)) {
    alert("Ce fichier ne contient pas de sauvegarde de l'agenda.");
    return;
  }

  const notes = donnees.evaluations.filter(aNote).length;
  const date = objet.exporteLe ? ` du ${new Date(objet.exporteLe).toLocaleDateString("fr-CH")}` : "";
  const ok = confirm(
    `Importer la sauvegarde${date} ?\n\n` +
    `• ${donnees.matieres.length} matières\n` +
    `• ${donnees.horaire.cours.length} périodes d'horaire\n` +
    `• ${donnees.devoirs.length} devoirs\n` +
    `• ${donnees.evaluations.length} évaluations (dont ${notes} notées)\n\n` +
    `⚠️ Tes données actuelles seront remplacées.`);
  if (!ok) return;

  D = migrer(donnees);   // met à niveau une sauvegarde d'une ancienne version
  sauver();
  alert("Sauvegarde importée ✅");
  rafraichir();
}

/* ---------- Section affichée dans l'onglet Matières ---------- */

function sectionSauvegarde() {
  const derniere = D.reglages.derniereSauvegarde;
  const anciennete = derniere ? -ecartJours(derniere) : null;
  const rappel = anciennete === null || anciennete > 30;   // rappel si jamais faite ou > 30 jours

  let texte;
  if (anciennete === null) texte = "Aucune sauvegarde pour l'instant.";
  else if (anciennete === 0) texte = "Dernière sauvegarde : aujourd'hui.";
  else texte = `Dernière sauvegarde : ${dateRelative(derniere)}.`;

  return `
    <p class="section-titre">Sauvegarde</p>
    <div class="liste">
      <button class="ligne" data-exporter>
        <span class="pastille" style="background:color-mix(in srgb, var(--accent) 15%, transparent)">📤</span>
        <div class="infos">
          <div class="titre">Exporter mes données</div>
          <div class="sous-titre ${rappel ? "rouge" : ""}">${texte}</div>
        </div>
        <span class="chevron">›</span>
      </button>
      <button class="ligne" data-importer>
        <span class="pastille" style="background:color-mix(in srgb, var(--succes) 15%, transparent)">📥</span>
        <div class="infos">
          <div class="titre">Importer une sauvegarde</div>
          <div class="sous-titre">Remplace les données de cet appareil</div>
        </div>
        <span class="chevron">›</span>
      </button>
    </div>
    <p class="note-bas">Tes données restent uniquement sur cet appareil. Exporte-les de temps en temps
      (ex. dans iCloud Drive) : c'est aussi comme ça que tu peux les copier de l'iPhone vers ton PC.</p>`;
}

/* ---------- Au démarrage : demander un stockage « persistant » ----------
   Le navigateur évitera alors d'effacer les données s'il manque de place. */
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
