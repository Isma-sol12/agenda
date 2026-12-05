# Refonte visuelle « Encre et ardoise » — suivi

Branche `agendo/redesign`, créée depuis `agendo/lot-3-interfaces` après la validation de l'étape 3.4. La PR #3
n'est pas touchée. L'étape 3.5 reprendra après la refonte.

## Décisions validées

- Direction « Encre et ardoise » : fond neutre (papier en clair, ardoise en sombre), sans halos, dégradés,
  lueurs ni verre ; une seule couleur d'action, l'encre bleue ; rouge « stylo du prof » pour le retard et la
  suppression ; la couleur appartient aux matières.
- Police **Outfit conservée** : on travaille d'abord la hiérarchie, les graisses, les espacements et l'échelle.
- **Couleurs des matières inchangées** (catalogue et choix de l'élève).
- Maquettes Néon (`agendo/`) **archivées sans changement**.
- Présentation seulement : aucune nouvelle fonctionnalité, aucune logique métier, base, format de sauvegarde,
  routes ni noms accessibles modifiés.
- Une étape à la fois, avec captures avant / après (clair et sombre) et tous les tests, puis validation.

## Étapes

| # | Étape | État |
|---|---|---|
| 1 | Jetons, hiérarchie typographique, fond de l'app | validée (PR #4 en brouillon, CI réussie) |
| 2 | Composants communs (boutons, champs, choix, feuille, message, barre d'onglets, titres de section) | faite, en attente de validation |
| 3 | Horaire (jour, semaine, fiche d'un cours) | à faire |
| 4 | Devoirs | à faire |
| 5 | Matières | à faire |
| 6 | Premier lancement | à faire |
| 7 | Réglages et Sauvegarde | à faire |

## Étape 1 — Jetons, hiérarchie typographique, fond de l'app

- `src/ui/tokens.css` : nouvelles couleurs (fond `#F5F6F8` / `#16191F`, surfaces opaques `#FFFFFF` /
  `#1E222A`, bordures, texte, texte secondaire) ; encre `--color-accent` (texte et icônes : `#2747D6` /
  `#93A6FF`) et `--color-accent-fill` (remplissage sous texte blanc : `#2747D6` / `#3F5AE0`) ; rouge
  `#B42A23` en clair, `#FF7D73` en sombre. `--gradient-brand` devient l'encre unie : tous les dégradés
  disparaissent d'un coup, sans toucher aux composants (le nom sera retiré à l'étape 2). Jetons retirés, plus
  utilisés : halos, `--color-page`, `--gradient-neon`. Échelle typographique : titre de page 30 px gras (700
  au lieu de 800), titre 20, en-tête 17, texte 16, légende 15, note 13, petite note 12 ; interlignage 1,4.
- `src/ui/global.css` : taille et interlignage du texte de base pris dans l'échelle.
- `src/app/AppShell.module.css` : halos colorés du fond retirés (fond uni).
- Titres de page (`h1`) des six écrans : échelle commune (Devoirs, Horaire, Matières, page provisoire,
  Sauvegarde, Réglages et premier lancement).
- `index.html`, `vite.config.ts` : couleur de la barre d'état (iPhone) et du manifeste alignées sur le fond.
- Test e2e `app-path.spec.ts` (« pas d'éclair sombre… ») : valeurs attendues mises à jour (même vérification).
- Contrastes : vérifiés par calcul (texte, texte secondaire, encre, rouge sur fond et surfaces ; blanc sur
  l'encre : 7,1 et 5,6). axe a relevé un défaut en clair : le rouge `#C8322A` sur le fond teinté du bouton
  « Supprimer » (4,0) ; corrigé avec `#B42A23` (4,7).
- Restes connus, traités aux étapes suivantes : lueur rose sous les boutons principaux et le « ＋ », pastille
  rose de l'onglet Devoirs, libellés en petites capitales, engrenage en emoji, mot en couleur dans les titres
  du premier lancement.

## Étape 2 — Composants communs

Présentation seulement : aucun changement de logique, de base, de format de sauvegarde, de route ni de nom
accessible. Couleurs des matières inchangées.

- **Jetons** (`tokens.css`) : arrondis réduits à trois rôles, `--radius-sm` 8 px (boutons, champs, choix),
  `--radius-md` 12 px (blocs, listes, messages), `--radius-lg` 16 px (feuilles du bas, bouton flottant) ;
  nouveau `--color-border-strong` (contour des champs, des choix et des boutons secondaires : au moins 3:1 sur
  la surface, WCAG 1.4.11) ; `--fab-size` 56 px ; `--gradient-brand` **supprimé** (tous ses usages, dont
  ceux des écrans, deviennent `--color-accent-fill`, rendu identique depuis l'étape 1).
- **Boutons** : encre unie, graisse 600, 16 px, plus de lueur rose ; état pressé (assombri) ; secondaire à
  contour renforcé.
- **Bouton flottant « ＋ »** : bleu uni, ombre neutre légère, 56 px, icône au trait.
- **Champs, listes déroulantes, dates, heures** : libellés en casse normale (15 px, graisse 600, gris), contour
  renforcé, aide 13 px, erreur 15 px.
- **Choix (cartes et pastilles)** : contour renforcé ; choisi = trait d'encre double et fond teinté.
- **Feuilles** : ombre lourde retirée, poignée visible dans les deux thèmes, titre 20 px / 700.
- **Message temporaire** : contour renforcé, ombre neutre légère, 15 px.
- **Barre d'onglets** : fond opaque (flou retiré), onglet actif en encre avec trait plus épais (plus de
  pastille dégradée), compteur en rouge.
- **Blocs, états vides et erreurs** : surface unie, sans flou ; la carte « matière » devient une teinte plate
  avec trait plein à gauche.
- **Titres de section et libellés** : casse normale, 15 px, graisse 600. Pour ne pas mélanger deux styles dans
  une même feuille, les copies de ces styles dans les CSS des écrans (Devoirs, Horaire, Matières, premier
  lancement, Sauvegarde) ont reçu **la même typographie, rien d'autre** ; leur mise en page reste pour les
  étapes 3 à 7.
- **Icônes** : nouveau composant `Icon` (`settings`, `plus`), trait de 2 px, décoratif. Il remplace l'emoji ⚙️
  (Horaire, Matières) et le « ＋ » de l'en-tête de l'Horaire et du bouton flottant ; boutons d'en-tête sans
  cercle ni bordure, en encre. Clé de texte `homework.addIcon` retirée (plus utilisée).
- **Restes, prévus aux étapes suivantes** : chevrons « ‹ › » en texte (navigation de l'Horaire, retour de
  Sauvegarde), « ＋ » de la fiche d'un cours et de la carte « Ajouter une matière », lueur et cercle de
  sélection des pastilles de matière, halos flous des cartes de matières, mot en couleur dans les titres du
  premier lancement, pastilles de filtre en forme de capsule, rangée de filtres coupée à droite.
