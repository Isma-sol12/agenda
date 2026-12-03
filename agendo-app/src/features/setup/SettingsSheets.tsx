/* =========================================================
   Feuilles de modification des Réglages (étape 3.1)

   Chaque feuille modifie UNE partie de la configuration, en une
   transaction, sans réinitialiser et sans supprimer de données :
   - prénom (facultatif) ;
   - école (le profil garde tout le reste) ;
   - année et périodes (une période qui a des notes ne peut pas être
     retirée : refus « inUse », rien n'est écrit) ;
   - matières ajoutées depuis le catalogue (jamais de doublon).
   Une erreur laisse la feuille ouverte avec les réponses saisies.
   ========================================================= */
import { useMemo, useState, type ReactNode } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { StudentProfile } from "../../domain/schemas/student";
import type { AcademicPeriod, AcademicYear } from "../../domain/schemas/academic";
import type { Subject } from "../../domain/schemas/subject";
import type { LocalDate } from "../../domain/schemas/common";
import type { ProfileCatalog } from "../../profiles/catalog";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { CantonTypeFields, RulesCard, SchoolGradeFields } from "./SchoolFields";
import { PeriodsFields, YearDatesFields } from "./YearFields";
import { selectedChoices, SubjectPicker, type SubjectSelection } from "./SubjectPicker";
import { catalogPicks, checkFirstName, checkSchool, checkYear, MAX_FIRST_NAME, schoolValuesOf, subjectDraftOf, suggestYearLabel, yearValuesOf, type SchoolErrors, type SchoolValues, type YearErrors, type YearValues } from "./setup";
import { setCurrentYear, setupErrorMessage, updateProfile } from "./save";
import styles from "./Setup.module.css";

type Db = Pick<ReadyDatabase, "transaction" | "repositories">;
/** Résultat d'un enregistrement : `false` = champs à corriger (erreurs déjà affichées). */
type SaveOutcome = boolean;

interface EditSheetProps {
  title: string;
  onClose: () => void;
  /** Appelé quand tout est écrit (la feuille se ferme alors). */
  onSaved: () => void;
  onSave: () => Promise<SaveOutcome>;
  saveLabel?: string;
  /** Rien à enregistrer (ex. aucune matière cochée). */
  empty?: boolean;
  children: ReactNode;
}

/** Feuille avec formulaire : un seul enregistrement à la fois, erreurs annoncées, fermée seulement si tout est écrit. */
export function EditSheet({ title, onClose, onSaved, onSave, saveLabel = t("settings.save"), empty = false, children }: EditSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Sheet open title={title} onClose={onClose} dismissible={!busy}>
      <form
        aria-label={title}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(undefined);
          onSave().then(
            (done) => {
              setBusy(false);
              if (done) onSaved();
            },
            (failure: unknown) => {
              setBusy(false);
              setError(setupErrorMessage(failure));
            },
          );
        }}
      >
        {children}
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" block disabled={empty} busy={busy} busyLabel={t("setup.saving")}>{saveLabel}</Button>
          <Button variant="ghost" block disabled={busy} onClick={onClose}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}

export function NameSheet({ db, profile, onClose, onSaved }: { db: Db; profile: StudentProfile; onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState(profile.firstName ?? "");
  const [error, setError] = useState<string>();
  return (
    <EditSheet
      title={t("settings.name.title")}
      onClose={onClose}
      onSaved={onSaved}
      onSave={async () => {
        const checked = checkFirstName(value);
        if (!checked.ok) {
          setError(checked.error);
          return false;
        }
        await updateProfile(db, profile, { firstName: checked.firstName });
        return true;
      }}
    >
      <TextField label={t("setup.name.label")} hint={t("setup.name.hint")} placeholder={t("setup.name.placeholder")} value={value} maxLength={MAX_FIRST_NAME * 2} autoComplete="given-name" error={error} onChange={(e) => setValue(e.target.value)} />
    </EditSheet>
  );
}

export function SchoolSheet({ db, profile, catalog, onClose, onSaved }: { db: Db; profile: StudentProfile; catalog: ProfileCatalog; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState<SchoolValues>(() => schoolValuesOf(profile));
  const [errors, setErrors] = useState<SchoolErrors>({});
  return (
    <EditSheet
      title={t("settings.school.title")}
      onClose={onClose}
      onSaved={onSaved}
      onSave={async () => {
        const checked = checkSchool(catalog, values);
        if (!checked.ok) {
          setErrors(checked.errors);
          return false;
        }
        setErrors({});
        await updateProfile(db, profile, checked.fields);
        return true;
      }}
    >
      <CantonTypeFields catalog={catalog} values={values} onChange={setValues} errors={errors} />
      {values.schoolTypeKey !== "" && <SchoolGradeFields catalog={catalog} values={values} onChange={setValues} errors={errors} />}
      <RulesCard catalog={catalog} values={values} />
      <p className={styles.note}>{t("settings.school.keepsData")}</p>
    </EditSheet>
  );
}

interface YearSheetProps {
  db: Db;
  /** Année modifiée ; absente = nouvelle année. */
  year: AcademicYear | undefined;
  periods: readonly AcademicPeriod[];
  today: LocalDate;
  onClose: () => void;
  onSaved: () => void;
}

export function YearSheet({ db, year, periods, today, onClose, onSaved }: YearSheetProps) {
  const [values, setValues] = useState<YearValues>(() => (year === undefined ? { label: suggestYearLabel(today), start: "", end: "", periods: [] } : yearValuesOf(year, periods)));
  const [errors, setErrors] = useState<YearErrors>({});
  return (
    <EditSheet
      title={year === undefined ? t("settings.year.add") : t("settings.year.title")}
      onClose={onClose}
      onSaved={onSaved}
      onSave={async () => {
        const checked = checkYear(values);
        if (!checked.ok) {
          setErrors(checked.errors);
          return false;
        }
        setErrors({});
        await db.transaction(async () => {
          const saved = await db.repositories.years.savePlan(checked.plan);
          if (year === undefined) await setCurrentYear(db, saved.year.id);
        });
        return true;
      }}
    >
      <YearDatesFields values={values} onChange={setValues} errors={errors} />
      <PeriodsFields values={values} onChange={setValues} errors={errors} />
      <p className={styles.note}>{t("settings.year.keepsGrades")}</p>
    </EditSheet>
  );
}

interface SubjectsSheetProps {
  db: Db;
  profile: StudentProfile;
  catalog: ProfileCatalog;
  subjects: readonly Subject[];
  onClose: () => void;
  onSaved: () => void;
}

export function SubjectsSheet({ db, profile, catalog, subjects, onClose, onSaved }: SubjectsSheetProps) {
  const picks = useMemo(() => catalogPicks(catalog.schoolTypes.get(profile.schoolTypeKey), profile.gradeLevel, subjects), [catalog, profile, subjects]);
  const [selection, setSelection] = useState<SubjectSelection>({ picked: {}, created: [] });
  const chosen = selectedChoices(picks, selection);
  return (
    <EditSheet
      title={t("settings.subjects.add")}
      saveLabel={t("settings.subjects.addCount", { count: chosen.length })}
      empty={chosen.length === 0}
      onClose={onClose}
      onSaved={onSaved}
      onSave={async () => {
        await db.transaction(async () => {
          for (const choice of chosen) await db.repositories.subjects.create(subjectDraftOf(choice));
        });
        return true;
      }}
    >
      <SubjectPicker picks={picks} selection={selection} onChange={setSelection} />
    </EditSheet>
  );
}
