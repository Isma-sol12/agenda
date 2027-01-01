# ui

Design system **« Encre et ardoise »** (refonte en cours, voir `docs/refonte-suivi.md`) : jetons, styles de
base et composants réutilisables. Il remplace progressivement le système « Néon » des maquettes
(`agendo/20b-aujourdhui-v2.html`, `agendo/22-devoirs.html`, `agendo/24-matieres.html`), qui restent archivées
sans changement.
Aucune logique métier ici ; aucun texte en dur (les libellés viennent de l'i18n ou des props).
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

## Styles

| Fichier | Rôle |
|---|---|
| `tokens.css` | Couleurs « Encre et ardoise », échelle typographique, rayons, espacements, thèmes sombre et clair ; nouvelle direction (neutre, noir et blanc, Figtree) limitée à l'Horaire et à Aujourd'hui par `data-look="horaire"` |
| `global.css` | Polices locales Outfit et Figtree (Horaire), styles de base, focus visible, mouvements réduits |

## Composants (`components/`)

| Fichier | Rôle | Maquette |
|---|---|---|
| `TabBar.tsx` | Barre noire flottante des 5 onglets : seul l'onglet actif montre son nom, dans une pastille blanche qui glisse ; onglet actif annoncé (`aria-current`) ; se réduit quand on descend dans une zone `data-shrinks-bar`, rouverte en remontant, au premier toucher ou au clavier ; pastille facultative (nombre visible, « 99+ » au-delà de 99, phrase complète lue) | prototype de décembre 2026 |
| `Button.tsx` | `primary` (encre unie), `secondary`, `danger`, `ghost` ; `block` ; `busy` (désactivé, annoncé occupé) ; `type="button"` par défaut | `.bouton-principal`, `.bouton-second` |
| `Icon.tsx` | Icônes d'interface au trait (`settings`, `plus`, `chevron-left`, `chevron-right`, `clock`, `pin`, `person`, `calendar`, `coffee`, `close`, `swap`, `star`), décoratives (`aria-hidden`), couleur du texte courant ; les emoji restent réservés aux matières | — |
| `Card.tsx` | Carte ; `accent` la teinte de la couleur d'une matière (`--c`) | `.carte` |
| `SectionHeader.tsx` | Titre de section en casse normale, ton `danger`, action à droite | `.section` |
| `TextField.tsx` | Champ ou zone de texte (`multiline`) avec étiquette, aide et erreur reliées (`aria-describedby`, `aria-invalid`) | `.lib`, `.champ` |
| `DateField.tsx` | Date toujours affichée et saisie au format suisse `JJ.MM.AAAA` (le champ natif suivrait la langue du téléphone, ex. MM/JJ/AAAA) ; valeur `AAAA-MM-JJ` dès qu'elle est complète ; clavier numérique | `.champ` (dates de l'année et des périodes) |
| `TimeField.tsx` | Heure toujours sur 24 h, affichée « 8h15 » (le champ natif suivrait la langue du téléphone : « 8:15 AM ») ; texte jamais reformaté pendant la frappe, reformaté en quittant le champ | `.champ` (horaire, plages) |
| `SelectField.tsx` | Liste déroulante native (menu du téléphone), première ligne « Choisis… », aide et erreur reliées | `.champ` (canton, établissement) |
| `ChoiceGroup.tsx` | Choix unique en cartes ou en pastilles : boutons radio natifs habillés (flèches du clavier), rien de choisi d'office | `.choix`, `.puce` (type d'école, année, périodes) |
| `States.tsx` | `LoadingState` (`role="status"`), `EmptyState`, `ErrorState` (`role="alert"`, Réessayer) | — |
| `Sheet.tsx` | Feuille du bas modale : focus piégé puis rendu, arrière-plan inerte et figé, Échap et voile (sauf `dismissible={false}`) ; `icon` facultatif : en-tête avec pictogramme et bouton « Fermer » ; toujours au-dessus du message temporaire | `.voile`, `.feuille`, `.tirette` |
| `HoldButton.tsx` | Bouton à maintenir 0,9 s pour une suppression annulable ensuite ; un toucher court ne fait rien ; au clavier, deux appuis | prototype de décembre 2026 |
| `ConfirmDialog.tsx` | Confirmation (`alertdialog`) ; focus sur « Annuler » ; boutons bloqués pendant l'action | `.feuille` |
| `Toast.tsx` | `ToastProvider` / `useToast()` : message temporaire (5 s, 8 s avec « Annuler »), une zone d'annonce unique ; placé juste au-dessus de la barre d'onglets, ou au-dessus du bouton flottant s'il y en a un (attribut `data-floating-action`, tailles `--fab-size` et `--fab-gap`) : il ne masque jamais l'un ni l'autre | — |

## Règles d'accessibilité

- Cibles tactiles d'au moins 44 px (`--tap-min`).
- Toute fenêtre modale a un titre relié ; le focus y entre, y reste, puis revient à l'élément d'origine.
- Les erreurs sont annoncées (`role="alert"`) et reliées au champ concerné.
- Les messages temporaires passent par une seule zone `role="status"`, toujours présente.
- Vérifié automatiquement par axe (`tests/e2e/accessibility.spec.ts`).
