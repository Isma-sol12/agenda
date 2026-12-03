# domain

Modèle de données d'Agendo, **sans React, sans stockage ni interface** (règle ESLint).
Couverture de tests exigée : **100 %** (seuil bloquant dans `vitest.config.ts`).

| Fichier | Rôle |
|---|---|
| `schemas/common.ts` | Types de base marqués (Zod) : `Id`, `LocalDate`, `LocalTime`, `Timestamp`, `Centi`, `Color`, `Icon`, `WeekPattern` |
| `ids.ts` | Création d'identifiants UUID v4 |
| `dates.ts` | Dates locales sans fuseau, jours de la semaine, semaines A/B, périodes de dates (bornes incluses) |
| `times.ts` | Heures `HH:mm`, créneaux `[début, fin)`, détection des chevauchements |
| `centi.ts` | Saisie et affichage exacts des centièmes (aucun nombre à virgule) |

Règle : une valeur marquée (`LocalDate`, `Color`…) ne s'obtient **que par validation**.
Toute donnée venue de l'extérieur passe donc par un schéma avant d'être utilisée.
