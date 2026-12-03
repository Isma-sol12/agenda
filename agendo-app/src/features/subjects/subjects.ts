/* =========================================================
   Logique de l'onglet Matières (sans React)

   - Palette et icônes proposées : celles des matières du catalogue
     (profils validés), donc les couleurs Néon des maquettes.
   - Le formulaire ne fait qu'un contrôle de confort (nom vide ou trop
     long) ; la validation qui fait foi est celle du dépôt (Zod +
     intégrité), avant chaque écriture.
   ========================================================= */
import type { ProfileCatalog } from "../../profiles/catalog";
import type { Subject } from "../../domain/schemas/subject";
import type { Color, Icon } from "../../domain/schemas/common";
import type { Draft } from "../../db/repositories/base";
import { RepositoryError } from "../../db/errors";
import { isTranslationKey, t } from "../../i18n";
import { compareText } from "../../utils/compare";

/** Longueur maximale d'un nom de matière (schéma Subject.customName). */
export const MAX_SUBJECT_NAME = 40;

export interface SubjectChoices {
  colors: Color[];
  icons: Icon[];
}

/** Couleurs et icônes des matières du catalogue, sans doublon, dans l'ordre des fichiers. */
export function subjectChoices(catalog: ProfileCatalog): SubjectChoices {
  const colors = new Set<string>();
  const icons = new Set<string>();
  for (const type of catalog.schoolTypes.values()) {
    for (const s of [...type.subjects, ...type.options]) {
      colors.add(s.color);
      icons.add(s.icon);
    }
  }
  return { colors: [...colors] as Color[], icons: [...icons] as Icon[] };
}

/** Nom d'une couleur pour les lecteurs d'écran (« Cyan »), sinon « Couleur n ». */
export function colorLabel(color: Color, index: number): string {
  const key = `color.${color.slice(1).toUpperCase()}`;
  return isTranslationKey(key) ? t(key) : t("subjects.colorOption", { index: index + 1 });
}

/** Nom affiché : nom personnalisé, sinon nom traduit du catalogue, sinon la clé. */
export function subjectName(subject: Pick<Subject, "customName" | "catalogKey">): string {
  if (subject.customName !== undefined) return subject.customName;
  const key = `subject.catalog.${String(subject.catalogKey)}`;
  // Clé inconnue (matière venue d'un autre profil ou d'une version plus récente) : la clé elle-même
  return isTranslationKey(key) ? t(key) : String(subject.catalogKey);
}

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

/** Matières affichées : actives et non archivées, par ordre alphabétique (puis identifiant). */
export function visibleSubjects(subjects: readonly Subject[]): Subject[] {
  return subjects
    .filter((s) => s.archivedAt === undefined && s.deletedAt === undefined)
    .sort((a, b) => collator.compare(subjectName(a), subjectName(b)) || compareText(a.id, b.id));
}

export interface SubjectFormValues {
  name: string;
  color: Color;
  icon: Icon;
}

export type SubjectFormResult = { ok: true; draft: Draft<Subject> } | { ok: false; error: string };

/** Contrôle de confort, puis brouillon pour le dépôt (qui revalide tout). */
export function toSubjectDraft(values: SubjectFormValues): SubjectFormResult {
  const name = values.name.trim().replace(/\s+/g, " ");
  if (name === "") return { ok: false, error: t("subjects.error.nameRequired") };
  if ([...name].length > MAX_SUBJECT_NAME) return { ok: false, error: t("subjects.error.nameTooLong", { max: MAX_SUBJECT_NAME }) };
  // Déclaration par défaut : la matière compte. Les règles officielles du profil décident
  // quand elles tranchent (étape 2.4) ; rien n'est supposé ici.
  return { ok: true, draft: { customName: name, color: values.color, icon: values.icon, countsInGeneralAverage: true } as Draft<Subject> };
}

/** Message clair pour une écriture refusée. Dans tous les cas, rien n'a été enregistré. */
export function saveErrorMessage(error: unknown): string {
  if (error instanceof RepositoryError) {
    if (error.code === "storageFull") return t("subjects.error.storageFull");
    if (error.code === "validation" || error.code === "integrity") return t("subjects.error.invalid");
  }
  return t("subjects.error.storage");
}
