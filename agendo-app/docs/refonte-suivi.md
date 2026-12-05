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
| 2 | Composants communs (boutons, champs, choix, feuille, message, barre d'onglets, titres de section) | validée |
| 3 | Horaire (jour, semaine, fiche d'un cours) | corrections G1–G5 faites (validation visuelle : non validable avant corrections), en attente de validation |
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
- **Restes, prévus aux étapes suivantes** : chevron « ‹ » en texte du retour de Sauvegarde, « ＋ » de la carte « Ajouter une matière », lueur et cercle de
  sélection des pastilles de matière, halos flous des cartes de matières, mot en couleur dans les titres du
  premier lancement, pastilles de filtre en forme de capsule, rangée de filtres coupée à droite.

## Étape 3 — Horaire (vue jour, vue semaine, fiche d'un cours)

Présentation seulement : aucune logique (`schedule.ts`), base, sauvegarde, route ni nom accessible modifiés
(`courseLabel`, `blockLabel`, `stripLabel` inchangés). Outfit et couleurs des matières conservés. Décisions
de l'élève : date de la fiche écrite « Le vendredi 4 déc. », **pas** de bouton « Aujourd'hui », cinq colonnes
de largeur égale en vue semaine.

- **Icônes** (`Icon`) : `chevron-left`, `chevron-right`, `clock`, `pin` (salle), `person` (enseignant·e),
  `calendar`, `coffee` (pause), `close` (annulé), `swap` (déplacé). Elles remplacent les chevrons « ‹ › », l'emoji
  ☕ et le « ＋ » de « Devoirs pour ce cours ».
- **Navigation** : boutons précédent / suivant de 44 px à contour renforcé et chevron en encre ; plage de dates en
  17 px ; étiquette de semaine teintée (« A/B ? » : contour plein au lieu des pointillés, le mot dit ce qui
  manque) ; bande des jours : jour choisi = pavé plein, aujourd'hui = point sous le numéro (en plus de
  `aria-current`).
- **Vue jour** : cartes à fond neutre avec liseré et pastille de la couleur de la matière, rayon 12 px ; nom en
  17 px gras, puis heure (en premier, plus appuyée), salle, enseignant·e en trois infos à icône (plus de « · ») ;
  « En cours » = fond teinté et contour plein (plus d'anneau jaune), toujours écrit ; ligne « Maintenant » et
  ligne de la vue semaine en rouge « stylo du prof ».
- **Vue semaine** : grille élargie aux bords de l'écran (colonnes d'environ 64 px au lieu de 59 px), blocs à fond neutre
  teinté et liseré ; le nom passe à la ligne (césure) au lieu d'être tronqué, **la salle reste toujours visible** ;
  le bloc s'adapte à sa durée (requêtes de conteneur) : une heure ou plus = emoji + nom (3 lignes) + salle,
  moins d'une heure = nom (2 lignes) + salle, 30 minutes = nom (1 ligne) + salle.
- **Annulé / déplacé sans dépendre de la couleur** : vue jour, mot en pastille avec croix ou flèches (contour
  rouge / encre) ; texte barré, rayures et pointillés pour l'annulé ; vue semaine, pastille ronde au coin du bloc
  (croix ou flèches) en plus du barré, des rayures et des pointillés, et **légende** sous la grille (seulement les
  formes présentes cette semaine).
- **Fiche d'un cours** : icône de la matière à côté du récit « vendredi · H1–H2 · Toutes les semaines » (texte
  inchangé), infos en liste à icônes séparée par de fins traits (au lieu de quatre cartes), rubrique « Le
  vendredi 4 déc. » (au lieu de « Le 04.12.2026 ») et état du jour en encadré.
- **Harmonisation** : rayons 10 / 14 / 16 / 18 px de `Schedule.module.css` ramenés aux jetons (8 / 12 / 16 px).
- **Tests** : `Icon.test.tsx` (onze dessins distincts), `SchedulePage.test.tsx` (heure · salle · enseignant,
  date de la fiche, légende de la vue semaine) ; l'assertion « 8h00–8h45 · B204 · Mme Keller » devient « 8h00–8h45
  B204 Mme Keller » (même contenu et même ordre, sans les points).
- **Restes** : fiche de devoir et formulaires de l'Horaire (étape 4 et suivantes), chevron « ‹ » de Sauvegarde.

### Étape 3 — passe de correction G1 à G5 (grille de la vue semaine)

La validation visuelle de la grille (320 et 390 px, 5 et 7 jours, 1 à 3 cours simultanés, durées de 10 à 90
minutes, annulés et déplacés, clair et sombre) a conclu « non validable ». Corrections ciblées, sans changer
la base, la sauvegarde, les routes ni les noms accessibles :

| # | Problème constaté | Correction | Tests |
|---|---|---|---|
| G1 | Cours de 10 à 20 minutes dessinés sur 3 à 7 px : illisibles | Un cours est **dessiné sur 30 minutes au moins** (`placeCourses` / `gridBounds` reçoivent la durée minimale ; l'horaire réel reste dans le nom accessible et la fiche). Les bornes de la grille en tiennent compte | `schedule.test.ts`, `WeekGrid.test.tsx`, e2e |
| G2 | La salle prenait la place du nom | Nom (au moins une ligne, 3 / 2 / 1 selon la hauteur) puis salle sur une seule ligne coupée par « … » ; l'emoji disparaît d'abord ; la salle ne repousse plus le nom | `WeekGrid.test.tsx` (contrat CSS), e2e |
| G3 | Cours simultanés trop étroits (colonnes d'environ 8 px) | Chaque jour réserve au moins 56 px **par cours simultané** ; les jours sans cours simultanés gardent un plancher de 48 px (56 px au-delà de 5 jours) | `schedule.test.ts` (`weekColumns`), e2e (≥ 52 px par cours) |
| G4 | Semaine de 7 jours : colonnes écrasées, pas de défilement | Un seul conteneur à défilement horizontal pour l'en-tête et la grille (même gabarit de colonnes, alignement mesuré à 0,00 px avant et après défilement) ; colonne des heures figée ; ligne « maintenant » après la colonne figée ; le balayage de changement de semaine est ignoré quand le doigt a fait défiler la grille | `WeekGrid.test.tsx`, `SchedulePage.test.tsx` (geste), e2e |
| G5 | Cibles tactiles trop petites | Plus aucun bloc sous 24 px (WCAG 2.5.8) ; pas de chevauchement ; pastilles d'état ne mordant aucun bloc | e2e (24 px, chevauchements, toucher, clavier mesurés au harnais) |

Décisions à valider par l'élève :

1. Les colonnes avec cours simultanés sont **plus larges** (largeurs inégales) et la grille peut défiler même à
   5 jours : cela assouplit la décision « cinq colonnes de largeur égale ». À 5 jours sans cours simultanés,
   les colonnes restent égales.
2. Un cours de moins de 30 minutes est dessiné sur 30 minutes (l'horaire exact reste lu et affiché dans la fiche).
3. Les blocs de 30 à 43 px de haut restent sous la cible de 44 px (≥ 24 px respecté) ; la vue Jour offre de
   grandes cibles pour les mêmes cours.
4. L'indication « Balaie… » est inchangée ; au bord de la grille, le balayage change encore de semaine.

### À traiter séparément — G6 (hors de cette passe)

Étiquettes d'heures qui se chevauchent par endroits, étiquette « 10h00 » dépassant d'environ 1,5 px de la
colonne figée, pastille « maintenant » qui peut recouvrir une étiquette d'heure voisine. Constatées à la validation
visuelle ; **non corrigées** volontairement (instruction de la passe de correction). À reprendre dans une passe
dédiée après validation de cette étape.
