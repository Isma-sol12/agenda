# Mesures des zones tactiles — grille Horaire

> Généré lors de l'audit Codex (décembre 2026, branche `agendo/redesign`).  
> Jeu de test : `tests/e2e/week-grid.spec.ts`, semaine du 2 déc. 2026, 7 jours.

## Résumé

| Mesure | Valeur |
|--------|--------|
| Cours totaux dans le jeu de test | 12 |
| Zones ≥ 44 px de haut | 10 (83 %) |
| Zones < 44 px de haut | 2 (17 %) |
| Chevauchements de zones | 0 |
| Alignement en-tête / grille | 0,00 px |
| Colonne des heures figée | oui (`position: sticky`) |

## Cours avec zone < 44 px (cas documentés)

Ces deux cours ne peuvent pas atteindre 44 px parce qu'aucun côté ne peut grandir d'un pixel :
voisin ou bord de grille à moins de 1,5 px. Le test e2e le vérifie (`blockedSides`).

| Cours | Durée | Dessin | Zone | Raison |
|-------|-------|--------|------|--------|
| Biologie C12, vendredi 13h15–13h25 | 10 min | 10,7 px | ~16 px | Coincé entre Chimie (13h00–13h10) et Histoire (13h30–13h40), 5 min de pause de chaque côté |
| Histoire H4, vendredi 13h30–13h40 | 10 min | 10,7 px | ~21 px | Dernier cours du bloc, collé au bord inférieur de la grille (aucun espace au-dessous) |

**Ces cours sont artificiels** (créés pour tester les limites de l'algorithme). Dans les collèges
genevois, toutes les périodes durent **45 minutes** (voir profils dans `src/profiles/data/schools/`).
Un cours de 45 min produit un dessin de **48 px**, soit une zone de 48 px sans croissance nécessaire.

## Largeurs de colonne selon le nombre de voies simultanées

| Voies | Largeur colonne min | Largeur contenu/voie | Validation |
|-------|--------------------|-----------------------|------------|
| 1 (normal, jusqu'à 5 jours) | 48 px | 46 px | ≥ 44 px ✓ |
| 1 (au-delà de 5 jours) | 56 px | 54 px | ≥ 44 px ✓ |
| 2 (semaine A/B — cas courant) | 112 px | 54 px/voie | ≥ 44 px ✓ |
| 3 (test adversarial) | 168 px | 54 px/voie | ≥ 52 px ✓ (testé) |

## Contrainte de navigateur

**Version iOS minimale supportée : iOS 16** (Safari 16).  
Raisons : `container-type: size` et `overscroll-behavior-x: contain` non supportés avant Safari 16.  
Validation couverte : Chromium (émulation iPhone 13, vrai toucher CDP).  
Validation non couverte : Safari iOS réel. Tester manuellement avant mise en production.

## Captures de référence

Générées par `UPDATE_SCREENSHOTS=1 npm run test:e2e -- tests/e2e/week-grid.spec.ts`.

| Fichier | Description |
|---------|-------------|
| `grid-start-390w-light.png` | Grille chargée, 390 px, thème clair |
| `grid-start-320w-light.png` | Grille chargée, 320 px, thème clair |
| `grid-start-320w-dark.png` | Grille chargée, 320 px, thème sombre |
| `grid-end-390w-light.png` | Fin du défilement, 390 px, thème clair |
| `grid-end-320w-light.png` | Fin du défilement, 320 px, thème clair |
| `grid-3lanes-390w-light.png` | Trois voies simultanées (mercredi), 390 px, thème clair |
| `grid-3lanes-390w-dark.png` | Trois voies simultanées (mercredi), 390 px, thème sombre |
