/* =========================================================
   donnees.js – stockage des données de l'agenda
   Tout est sauvegardé dans le localStorage du navigateur,
   sous une seule clé, au format JSON.
   ========================================================= */

const CLE_STOCKAGE = "agenda-chavanne";

/* Matières par défaut (nom, couleur du rond, icône emoji) */
const MATIERES_PAR_DEFAUT = [
  { nom: "Français",          couleur: "#ff6b6b", icone: "📖" },
  { nom: "Math",              couleur: "#4dabf7", icone: "📐" },
  { nom: "Biologie",          couleur: "#51cf66", icone: "🧬" },
  { nom: "Physique",          couleur: "#845ef7", icone: "⚛️" },
  { nom: "Allemand",          couleur: "#fcc419", icone: "🇩🇪" },
  { nom: "Anglais",           couleur: "#339af0", icone: "🇬🇧" },
  { nom: "Géographie",        couleur: "#20c997", icone: "🌍" },
  { nom: "Italien",           couleur: "#40c057", icone: "🇮🇹" },
  { nom: "Histoire",          couleur: "#e8590c", icone: "🏛️" },
  { nom: "OC Arts visuels",   couleur: "#f06595", icone: "🎨" },
  { nom: "Philosophie",       couleur: "#868e96", icone: "💭" },
  { nom: "Sport",             couleur: "#fd7e14", icone: "🏃" },
  { nom: "Maîtrise de classe",couleur: "#5c7cfa", icone: "🧑‍🏫" },
];

/* Les 11 périodes du Collège André-Chavanne (début, fin) – 45 min chacune */
const PERIODES = [
  ["08:15", "09:00"], ["09:05", "09:50"], ["10:10", "10:55"], ["11:00", "11:45"],
  ["11:50", "12:35"], ["12:40", "13:25"], ["13:30", "14:15"], ["14:20", "15:05"],
  ["15:20", "16:05"], ["16:10", "16:55"], ["17:00", "17:45"],
];

/* Mon horaire (lu sur la feuille officielle).
   Format de chaque ligne : « jour période matière salle »
   jour : 1 = lundi … 5 = vendredi ; période : 1 à 11 */
const HORAIRE_PAR_DEFAUT = `
  1 1 Français A305 | 1 2 Français A305 | 1 3 Histoire B202 | 1 4 Histoire B202
  1 6 Italien A301  | 1 9 Math D305     | 1 10 Math D305
  2 1 Géographie CE02 | 2 2 Géographie CE02 | 2 3 Math D305 | 2 4 Math D305
  2 5 Allemand C204   | 2 7 Biologie B203   | 2 8 Biologie B203 | 2 9 Sport GYM3 | 2 10 Sport GYM3
  3 1 Anglais BE05 | 3 2 Anglais BE05 | 3 3 OC_Arts_visuels DR02 | 3 4 OC_Arts_visuels DR02
  4 1 Physique B104 | 4 2 Physique B104 | 4 3 Italien D305 | 4 4 Italien D305
  4 7 Français D205 | 4 8 Français D205
  5 3 Anglais BE01 | 5 4 Anglais BE01 | 5 7 Philosophie A305 | 5 8 Philosophie A305
  5 9 Allemand C306 | 5 10 Allemand C306 | 5 11 Maîtrise_de_classe A305`;

/* Transforme le texte ci-dessus en liste de cours */
function horaireParDefaut(matieres) {
  return HORAIRE_PAR_DEFAUT.split(/[|\n]/).map(l => l.trim()).filter(Boolean)
    .map(ligne => {
      const [jour, periode, nom, salle] = ligne.split(/\s+/);
      const m = matieres.find(x => x.nom === nom.replace(/_/g, " "));
      const [debut, fin] = PERIODES[Number(periode) - 1];
      return { id: nouvelId(), jour: Number(jour), debut, fin, matiereId: m ? m.id : "", salle, prof: "" };
    });
}

/* Vacances scolaires genevoises 2026-2027 (premier et dernier jour sans cours, inclus).
   ⚠️ À vérifier sur ge.ch – modifiables dans l'onglet Matières → Vacances. */
const VACANCES_PAR_DEFAUT = [
  ["Jeûne genevois",         "2026-09-10", "2026-09-10"],
  ["Vacances d'automne",     "2026-10-19", "2026-10-23"],
  ["Vacances de Noël",       "2026-12-24", "2027-01-08"],
  ["Vacances de février",    "2027-02-15", "2027-02-19"],
  ["Vacances de Pâques",     "2027-03-26", "2027-04-09"],
  ["Pont de l'Ascension",    "2027-05-06", "2027-05-07"],
  ["Lundi de Pentecôte",     "2027-05-17", "2027-05-17"],
  ["Vacances d'été",         "2027-07-05", "2027-08-25"],
];

/* Crée un identifiant unique (pour retrouver un élément dans une liste) */
function nouvelId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* Structure complète des données, vide au départ */
function donneesInitiales() {
  const matieres = MATIERES_PAR_DEFAUT.map(m => ({ id: nouvelId(), prof: "", ...m }));
  return {
    version: 2,
    matieres,
    horaire: {
      // Ton horaire n'a pas de semaines A/B : chaque cours a lieu toutes les semaines
      // Chaque cours : { id, jour (1=lundi…5=vendredi), debut, fin, matiereId, salle, prof }
      cours: horaireParDefaut(matieres),
    },
    devoirs: [],           // { id, matiereId, description, dateRendu (AAAA-MM-JJ), fait }
    // Chaque évaluation : { id, matiereId, type ("epreuve"|"recitation"|"oral"), date, chapitre,
    //                      coef (pondération), note (1–6, ou null tant qu'elle n'est pas connue) }
    evaluations: [],
    // Chaque période de vacances : { id, nom, debut, fin } (dates incluses)
    vacances: VACANCES_PAR_DEFAUT.map(([nom, debut, fin]) => ({ id: nouvelId(), nom, debut, fin })),
    // Les notes sont enregistrées dans les évaluations (champ « note »)
    reglages: {
      debutSemestre2: "2027-02-01",   // date à partir de laquelle on compte le 2e semestre
      derniereSauvegarde: null,       // date du dernier export (pour le rappel)
      objectif: 4,                    // moyenne visée par défaut (chaque matière peut avoir la sienne)
    },
  };
}

/* ---------- Lecture / écriture ---------- */

/* Charge les données depuis le localStorage (ou crée les données initiales) */
function chargerDonnees() {
  try {
    const texte = localStorage.getItem(CLE_STOCKAGE);
    if (texte) return migrer(JSON.parse(texte));
  } catch (erreur) {
    console.error("Lecture impossible :", erreur);
  }
  return donneesInitiales();
}

/* Met à jour des données enregistrées par une ancienne version de l'app */
function migrer(d) {
  d = { ...donneesInitiales(), ...d };
  if (!d.version || d.version < 2) {
    // Version 2 : ajout de Sport et Maîtrise de classe + horaire pré-rempli
    MATIERES_PAR_DEFAUT.forEach(m => {
      if (!d.matieres.some(x => x.nom === m.nom)) d.matieres.push({ id: nouvelId(), prof: "", ...m });
    });
    if (!d.horaire || !d.horaire.cours || !d.horaire.cours.length) {
      d.horaire = { cours: horaireParDefaut(d.matieres) };
    }
    d.version = 2;
  }
  return d;
}

/* Variable globale contenant toutes les données de l'app */
let D = chargerDonnees();

/* Sauvegarde automatique : à appeler après chaque modification */
function sauver() {
  try {
    localStorage.setItem(CLE_STOCKAGE, JSON.stringify(D));
  } catch (erreur) {
    alert("Impossible de sauvegarder : " + erreur.message);
  }
}

/* ---------- Petits utilitaires ---------- */

/* Retrouve une matière par son id */
function matiere(id) {
  return D.matieres.find(m => m.id === id) ||
    { id: "", nom: "Matière supprimée", couleur: "#adb5bd", icone: "❔", prof: "" };
}

/* Date du jour au format AAAA-MM-JJ (heure locale, pas UTC) */
function aujourdhuiISO(decalageJours = 0) {
  const d = new Date();
  d.setDate(d.getDate() + decalageJours);
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}

/* Enregistre tout de suite (premier lancement ou données migrées) */
sauver();
