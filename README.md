# Agenda scolaire

Agenda personnel pour le Collège André-Chavanne : horaire, devoirs, évaluations, moyennes (système suisse).
Application web (HTML/CSS/JavaScript) installable sur l'écran d'accueil, qui fonctionne hors ligne.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | La page de l'app et la barre d'onglets |
| `css/style.css` | Tout le design (mode clair et sombre) |
| `js/donnees.js` | Stockage (localStorage), matières et horaire par défaut |
| `js/app.js` | Navigation, fenêtre de formulaire, outils de dates |
| `js/aujourdhui.js` | Écran d'accueil « Aujourd'hui » |
| `js/horaire.js` | Onglet Horaire (vue jour / semaine) |
| `js/devoirs.js` | Onglet Devoirs |
| `js/evaluations.js` | Évaluations (épreuves, récitations, oraux, pondération, notes) |
| `js/moyennes.js` | Onglet Moyennes |
| `js/objectif.js` | Note visée (note à obtenir pour atteindre un objectif) |
| `js/matieres.js` | Onglet Matières |
| `js/sauvegarde.js` | Export / import JSON |
| `js/vacances.js` | Vacances scolaires (jours sans cours) |
| `js/demarrage.js` | Démarrage, mise à jour automatique, mode hors ligne |
| `sw.js` | Service worker : met l'app en cache pour le mode hors ligne |
| `manifest.webmanifest` + `icones/` | Installation sur l'écran d'accueil |

## Mettre en ligne (GitHub Pages, gratuit)

1. Créer un compte sur https://github.com.
2. Bouton **+** (en haut à droite) → **New repository** → nom `agenda` → **Public** → **Create repository**.
3. Cliquer sur **uploading an existing file**, puis glisser **le contenu** du dossier `agenda`
   (`index.html`, `sw.js`, `manifest.webmanifest`, `README.md` et les dossiers `css`, `js`, `icones`)
   → **Commit changes**.
4. **Settings** → **Pages** → *Source* : **Deploy from a branch** → branche **main**, dossier **/ (root)** → **Save**.
5. Attendre 1 à 2 minutes. L'adresse est : `https://TON-PSEUDO.github.io/agenda/`

## Installer sur l'iPhone

1. Ouvrir l'adresse dans **Safari**.
2. Bouton **Partager** (carré avec une flèche) → **Sur l'écran d'accueil** → **Ajouter**.
3. Toujours ouvrir l'app depuis cette icône : les données de l'icône et celles de l'onglet Safari sont séparées.

## Installer sur le PC Windows

Ouvrir l'adresse dans **Edge** ou **Chrome** → icône **Installer** dans la barre d'adresse.

## Mettre à jour l'app

1. Sur GitHub : **Add file** → **Upload files** → glisser les fichiers modifiés → **Commit changes**.
2. Dans `sw.js`, augmenter le numéro : `agenda-v10` → `agenda-v11`.
3. Sur l'iPhone : ouvrir l'app avec Internet, la fermer complètement, la rouvrir.

Les données (devoirs, notes…) ne sont pas touchées par une mise à jour.
