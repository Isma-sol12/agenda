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
| 3 | Horaire (jour, semaine, fiche d'un cours) | remplacé par la présentation validée le 23.12.2026 (voir la dernière section) |
| 4 | Devoirs | faite (présentation seulement), en attente de validation |
| 5 | Matières | faite (présentation seulement), en attente de validation |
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
- **Restes, prévus aux étapes suivantes** : chevron « ‹ » en texte du retour de Sauvegarde, « ＋ » de la carte « Ajouter une matière » et halos flous des cartes de matières (traités à l'étape 5), mot en couleur dans les titres du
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
- **Restes** : fiche de devoir et formulaires de l'Horaire (traités à l'étape 4 pour les devoirs), chevron « ‹ » de Sauvegarde.

### Étape 3 — passe de correction G1 à G5 (grille de la vue semaine)

La validation visuelle de la grille (320 et 390 px, 5 et 7 jours, 1 à 3 cours simultanés, durées de 10 à 90
minutes, annulés et déplacés, clair et sombre) a conclu « non validable ». Corrections ciblées, sans changer
la base, la sauvegarde, les routes ni les noms accessibles :

| # | Problème constaté | Correction | Tests |
|---|---|---|---|
| G1 | Cours de 10 à 20 minutes dessinés sur 3 à 7 px : illisibles | (première passe : durée minimale de 30 minutes, **remplacée** dans la deuxième passe par la durée réelle et un texte déporté dans la zone tactile) | voir deuxième passe |
| G2 | La salle prenait la place du nom | Nom (au moins une ligne, 3 / 2 / 1 selon la hauteur) puis salle sur une seule ligne coupée par « … » ; l'emoji disparaît d'abord ; la salle ne repousse plus le nom | `WeekGrid.test.tsx` (contrat CSS), e2e |
| G3 | Cours simultanés trop étroits (colonnes d'environ 8 px) | Chaque jour réserve au moins 56 px **par cours simultané** ; les jours sans cours simultanés gardent un plancher de 48 px (56 px au-delà de 5 jours) | `schedule.test.ts` (`weekColumns`), e2e (≥ 52 px par cours) |
| G4 | Semaine de 7 jours : colonnes écrasées, pas de défilement | Un seul conteneur à défilement horizontal pour l'en-tête et la grille (même gabarit de colonnes, alignement mesuré à 0,00 px avant et après défilement) ; colonne des heures figée ; ligne « maintenant » après la colonne figée ; le balayage de semaine est réglé dans la deuxième passe | `WeekGrid.test.tsx`, `SchedulePage.test.tsx` (geste), e2e |
| G5 | Cibles tactiles trop petites | Pas de chevauchement ; pastilles d'état ne mordant aucun bloc ; zones tactiles de 44 px (deuxième passe) | voir deuxième passe |

Décisions de l'élève après cette première passe : colonnes de largeur variable **acceptées** ; durée minimale
dessinée de 30 minutes **refusée** ; cibles de 44 px à étudier ; balayage à revoir ; vérification multi-établissements.
Deuxième passe ci-dessous (elle remplace la « durée minimale dessinée » de G1 et le garde-fou de balayage de G4).

### Étape 3 — deuxième passe (durée réelle, zones tactiles, balayage, multi-établissements)

| Sujet | Solution | Tests |
|---|---|---|
| **Durée réelle conservée** | Plus aucune durée minimale dessinée : un cours de 10 minutes mesure 10,67 px (64 px par heure), `gridBounds` et `placeCourses` reviennent aux heures réelles. Les cours ne se chevauchent plus qu'en vrai | `schedule.test.ts`, `WeekGrid.test.tsx`, e2e (dessin = durée × 64/60) |
| **Zone tactile séparée du dessin** | Nouveau `touch-zones.ts` (logique pure) : la zone (le bouton) grandit à part, par pas d'un pixel, chaque cours à son tour, vers le haut et le bas, jusqu'à **44 px**, **uniquement dans l'espace libre** : elle contient toujours le dessin, ne recouvre ni un autre dessin ni une autre zone, reste dans la journée ; les cours côte à côte (simultanés) ne se gênent pas | `touch-zones.test.ts` (cas + 200 journées aléatoires : pas de chevauchement, dans la journée, 44 px ou plus aucune place), `WeekGrid.test.tsx`, e2e |
| **Texte des cours courts** | Dessin ≥ 31 px (29 minutes) : nom puis salle dans le dessin. Plus court : le texte est dans la zone, juste **au-dessous** (au-dessus s'il n'y a pas de place au-dessous), sur deux lignes (nom, salle) ou, faute de place, sur une ligne (la salle passe alors à la ligne et est coupée avant le nom), ou nulle part (le nom accessible dit tout) | idem + e2e (texte jamais sur un autre cours) |
| **Pastille d'état** | Gardée dans la zone tactile, donc sur de l'espace libre : elle ne mord jamais un autre cours | `WeekGrid.test.tsx` |
| **Balayage** | Règle unique : un geste horizontal **dans une grille qui défile** la fait défiler et ne change **jamais** de semaine, au milieu comme aux deux bords. Changer de semaine : les flèches (44 px) ou un balayage sur la ligne des dates ; une grille qui tient dans l'écran garde le balayage comme avant. L'indication sous la grille le dit | `SchedulePage.test.tsx` (milieu, bord gauche, bord droit), e2e (vrai toucher Chromium aux deux bords, sur la ligne des dates, grille qui ne défile pas) |
| **Multi-établissements** | Rien n'est codé en dur : matières, salles, enseignant·es et heures viennent des données de l'élève ; seules les plages H1, H2… viennent du profil de l'établissement (sans profil, l'élève saisit ses heures). Contrôle : aucune donnée d'André-Chavanne dans `src/` hors profil, tests et commentaires | `WeekGrid.test.tsx` (établissement fictif, matières personnalisées), e2e `other-school.spec.ts` (« Lycée du Lac » : matières, salles, professeurs inventés, modification, rechargement) |

**44 px, ce qui n'est pas possible et pourquoi.** Dans le jeu de test chargé (jusqu'à 25 cours dont plusieurs suites
de cours de 10 minutes), la zone reste sous 44 px seulement quand **aucun côté ne peut grandir d'un pixel** : (1)
trois cours de 10 minutes séparés de 5 minutes (le cours du milieu n'a que quelques pixels libres de part et
d'autre) ; (2) un cours collé au bord inférieur de la grille (le dernier de la semaine, qui finit à l'heure pleine).
Le test e2e vérifie ces deux faits (zone < 44 px ⇒ voisin ou bord à moins de 1,5 px des deux côtés). Un cours
collé à la grille pourrait être aidé par une marge de grille (non faite : elle changerait la géométrie de
l'horaire). En largeur : 44 px toujours atteints (colonne d'au moins 48 px ; 52 px par cours simultané).

**Décisions à valider.** (a) Le texte des cours de moins de 29 minutes sort du dessin (dans la zone tactile) au
lieu de rester dedans ; (b) sur une ligne, la salle disparaît avant le nom quand la colonne est très étroite
(48 px) ; (c) cours de 10 minutes séparés de 5 minutes : seul le nom accessible dit le nom et la salle du cours du milieu ;
(d) aucune marge ajoutée au bord de la grille.

## Étape 4 — Devoirs (liste, filtres, ligne, feuille d'ajout et de modification, bloc de la fiche de cours)

Présentation seulement : aucune logique, route, nom accessible, base ni sauvegarde modifié. Un seul fichier source
change, `src/features/homework/Homework.module.css` (les composants gardent leur structure ; `app/` régénéré par le build).

| Écart constaté (captures « avant ») | Correction |
|---|---|
| Filtres en capsules (999 px), rangée coupée à droite (« Toutes l… » à 390 px) | Rectangles à rayon 8 px et contour renforcé ; la rangée passe à la ligne (plus rien de caché) ; choisi = contour d'encre double + fond teinté, comme `ChoiceGroup` ; liste « Matière » sur le même modèle |
| Case « Fait » au contour de la couleur de la matière (contraste non garanti) | Contour neutre renforcé (3:1), remplie d'encre une fois cochée ; la matière est dite par le texte et l'icône |
| Ligne sans repère de matière | Liseré de 4 px de la couleur de la matière (comme les cartes de l'Horaire) ; en retard : liseré rouge + titre « En retard » (jamais la couleur seule) |
| Pastilles de matière à lueur (`box-shadow` flou) | Plus de lueur : teinte plate, contour renforcé ; choisie = contour d'encre double + coche (texte de remplacement vide) |
| Dates rapides (contour dégradé) et priorité (plein bleu) | Même état choisi que les filtres (encre double + fond teinté) ; rayons 14 px → 8 px |
| Rayons 12/14 px isolés (avis, message de la fiche, « Annuler ») | Ramenés aux jetons (8 / 12 px) |

- **Conservé** : rangée de pastilles de matière à défilement horizontal dans la feuille (décision 3.4.3), FAB, groupes,
  états vide/erreur/chargement, comportements au clavier.
- **Reste** : bloc « Devoirs pour ce cours » partage les lignes et styles ci-dessus (non capturé séparément).

## Étape 5 — Matières (grille, ajout, modification, archivées)

Présentation seulement : aucune logique, route, nom accessible, base ni sauvegarde modifié. Fichiers : `SubjectsPage.module.css`
et une ligne de `SubjectsPage.tsx` (l'icône `plus` remplace le texte « ＋ ») ; `app/` régénéré par le build.
`AppearanceFields` (couleur et icône) est partagé avec la configuration : il suit donc le même style.

| Écart constaté (captures « avant ») | Correction |
|---|---|
| Cartes en dégradé, halo flou et rayon de 22 px | Teinte plate de la matière (16 %), trait plein de 4 px à gauche et rayon 12 px, comme `Card` « accent » de l'Horaire ; couleurs des matières inchangées |
| Pastille d'icône translucide blanche | Fond de surface et fine bordure, rayon 8 px |
| Carte « Ajouter une matière » : « ＋ » en texte, bordure pointillée | Icône `plus` (trait de 2 px), contour renforcé plein, focus visible |
| Choix d'icône : contour fin, état choisi sans trait épais | Contour renforcé ; choisi = contour d'encre double et fond teinté (comme `ChoiceGroup`) |
| Rayons 14 / 16 / 22 px isolés (archivées, bouton de carte) | Ramenés aux jetons (8 / 12 px) |

- **Conservé** : pastilles de couleur rondes (anneau de sélection), grille à deux colonnes, matières archivées, états vide/erreur.
- **Restes** : halo des matières supprimé ici ; les étapes 6 (premier lancement) et 7 (Réglages) restent à faire.

### Contraintes de navigateur (audit Codex, décembre 2026)

L'audit indépendant Codex a identifié quatre problèmes bloquants. Après analyse des usages réels (horaires
genevois : 100 % de périodes de 45 minutes, aucune période < 18 min dans les profils renseignés) :

**Problèmes 1 et 2 reclassés en robustesse algorithmique.** Les cibles tactiles < 44 px et les trois voies
simultanées n'existent que dans le jeu de test adversarial (cours de 10 min artificiels, scénario de test de
résistance). Dans les collèges genevois, 2 voies simultanées au maximum (semaines A/B). L'algorithme les
gère correctement ; les cas résiduels sont documentés dans `docs/zone-measurements.md` et expliqués dans
le test e2e (cours coincé entre voisins OU collé au bord de grille).

**Problème 3 — défilement horizontal 7 jours :**
La grille est validée sous **Chromium (émulation iPhone 13, vrai toucher CDP)** : alignement 0,00 px,
colonne des heures figée, inertie, défilement aux deux bords. Elle n'est **pas validée** sur WebKit / Safari
iOS réel. Version iOS minimale supportée : **iOS 16** (Safari 16). Raisons :
- `container-type: size` (container queries du texte) : supporté depuis Safari 16.
- `overscroll-behavior-x: contain` (confinement du scroll) : supporté depuis Safari 16.
- `position: sticky` dans `overflow: auto` : stable depuis Safari 15.4.

Sur iOS 15 et antérieur, la grille s'affiche sans container queries (texte non adapté à la hauteur) et le
scroll peut se propager. Il n'existe pas de fallback CSS pur équivalent à `overscroll-behavior-x`. La
documentation demande un test manuel sur iPhone avant la mise en production.

**Problème 4 — preuves visuelles :** captures versionnées dans `docs/screenshots/`, mesures dans
`docs/zone-measurements.md`.

### À traiter séparément — G6 (hors de cette passe)

Étiquettes d'heures qui se chevauchent par endroits, étiquette « 10h00 » dépassant d'environ 1,5 px de la
colonne figée, pastille « maintenant » qui peut recouvrir une étiquette d'heure voisine. Constatées à la validation
visuelle ; **non corrigées** volontairement (instruction de la passe de correction). À reprendre dans une passe
dédiée après validation de cette étape.

## Horaire validé (23 décembre 2026)

Bao a refusé la direction « Encre et ardoise » le 22 décembre, puis validé un prototype de l'Horaire. Cette section
décrit son portage dans l'app ; elle remplace l'étape 3 et la partie G6 ci-dessus. `docs/zone-measurements.md` et
`docs/screenshots/` montrent l'ANCIENNE grille, gardés pour mémoire.

- **Vue jour** (à l'ouverture) : on glisse d'un jour à l'autre ; grande carte du cours en cours ou du prochain, puis
  « Ensuite » et « Déjà passé ». **Vue semaine** : cases égales, matin et après-midi, aujourd'hui en couleur et entouré.
- **Portée** : les couleurs et la police Figtree ne s'appliquent qu'à l'Horaire (`data-look="horaire"`) ; les autres
  onglets gardent leur style, sauf la barre d'onglets, commune. Aucune donnée, sauvegarde ni route modifiée.
- **Couleurs** : la teinte enregistrée de chaque matière, adoucie. Les maths sont donc bleu clair, pas jaunes comme
  dans le prototype. Emojis remplacés à l'écran par des dessins au trait (données inchangées).
- **Retiré**, comme dans le prototype : « Revenir à aujourd'hui », flèches de jour, pauses, ligne « Maintenant »,
  numéro de semaine. L'enseignant·e est dans la fiche du cours.
- **Gardé** alors que le prototype ne le montre pas : boutons « + » et réglages, avertissements « À vérifier »,
  lettre de la semaine en vue semaine.
- **Supprimer un cours** : maintenir le bouton 0,9 s (deux appuis au clavier), puis « Annuler » possible.
- **Texte agrandi** : vérifié à 320, 375 et 393 px avec le texte à 100, 125 et 150 % (`week-grid.spec.ts`).
- **Reste** : essai sur un vrai iPhone (tests faits sous Chromium seulement).

### Mode clair, sombre ou automatique

Réglages, « Apparence » : automatique (comme le téléphone, au départ), clair ou sombre. Le choix vaut pour toute l'app,
reste sur l'appareil et suit une restauration de sauvegarde. Une copie dans `localStorage` l'applique dès le démarrage
(`src/app/theme.ts`),
lue avant le premier affichage par `public/theme-start.js` : le fond du téléphone n'apparaît pas à l'ouverture.

## Aujourd'hui (1er janvier 2027)

Premier écran porté du prototype après l'Horaire (Bao : « laisse le prototype », puis « ok on avance »). Il remplace
« Bientôt ici ».

- **Cours** : celui en cours ou le prochain en grand, puis le suivant. **Devoirs** : aujourd'hui (rouge) et demain
  (orange), toujours écrits ; un devoir de priorité haute est « Important ». **Épreuves** : à venir, avec ajout,
  modification et suppression annulable.
- **Données** : aucune nouvelle version de la base ni de la sauvegarde ; les épreuves utilisent le type « évaluation »
  du lot 2 (coefficient 1, non demandé).
- **Couleurs** : les jetons `data-look="horaire"` prennent les valeurs actuelles du prototype (fond clair `#e9e8e4`,
  moins blanc ; feuilles plus claires que le fond en sombre). L'Horaire change donc aussi.
- **Pas encore là** : les absences (« Un cours manqué ? » et la rubrique Absences). Il faut d'abord un nouveau type de
  données, dans la base et dans la sauvegarde.
- **Devoirs passés** : pas montrés ici ; ils restent dans l'onglet Devoirs, sous « En retard », jusqu'à son portage.
- **Barre d'onglets** : elle ne se réduit plus en descendant, dans aucun onglet. Dans le prototype, sur l'iPhone de Bao,
  ce changement de taille bloquait le défilement ; une barre fixe l'a réglé.
- **Reste** : essai sur un vrai iPhone.
