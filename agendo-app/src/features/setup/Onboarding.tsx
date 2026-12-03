/* =========================================================
   Premier lancement (étape 3.1) : une question à la fois

   1. Prénom (facultatif : « Passer »)    4. Année scolaire
   2. Canton et type d'école              5. Périodes
   3. Établissement et degré              6. Matières
   Rien n'est écrit avant « Terminer » : tout est alors enregistré en une
   transaction (completeSetup). En cas d'erreur, rien n'est perdu : les
   réponses restent affichées et l'élève peut réessayer.
   Tout reste modifiable ensuite dans Réglages, sans réinitialiser.
   ========================================================= */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Subject } from "../../domain/schemas/subject";
import { timestampOf } from "../../domain/dates";
import type { ProfileCatalog } from "../../profiles/catalog";
import { useNow, useToday } from "../../app/clock";
import { t, type TranslationKey } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { TextField } from "../../ui/components/TextField";
import { CantonTypeFields, RulesCard, SchoolGradeFields } from "./SchoolFields";
import { PeriodsFields, YearDatesFields } from "./YearFields";
import { initialSelection, selectedChoices, SubjectPicker, type SubjectSelection } from "./SubjectPicker";
import { catalogPicks, checkFirstName, checkSchool, checkYear, MAX_FIRST_NAME, suggestYearLabel, type SchoolErrors, type SchoolValues, type YearErrors, type YearValues } from "./setup";
import { buildSetupDraft, completeSetup, setupErrorMessage } from "./save";
import styles from "./Setup.module.css";

const STEPS: ReadonlyArray<{ title: TranslationKey; text: TranslationKey; icon: string }> = [
  { title: "setup.name.title", text: "setup.name.text", icon: "👋" },
  { title: "setup.school.title", text: "setup.school.text", icon: "🏫" },
  { title: "setup.schoolDetail.title", text: "setup.schoolDetail.text", icon: "📍" },
  { title: "setup.year.title", text: "setup.year.text", icon: "🎒" },
  { title: "setup.periods.title", text: "setup.periods.text", icon: "🗓️" },
  { title: "setup.subjects.title", text: "setup.subjects.text", icon: "📚" },
];

/** Texte d'un titre sans les marques de mise en valeur. */
export function plainText(text: string): string {
  return text.replaceAll("*", "");
}

/** Titre avec un mot mis en valeur : « Ton *école* » (comme les maquettes). */
export function Emphasis({ text }: { text: string }): ReactNode {
  return text.split("*").map((part, i) => (i % 2 === 1 ? <span key={part} className={styles.emphasis}>{part}</span> : part));
}

interface Props {
  db: Pick<ReadyDatabase, "transaction" | "repositories">;
  catalog: ProfileCatalog;
  /** Matières déjà enregistrées (jamais recréées). */
  existingSubjects: readonly Subject[];
  /** Réponses déjà connues (configuration interrompue, données d'avant 3.1) : reprises, jamais perdues. */
  initial?: { firstName?: string | undefined; school?: SchoolValues | undefined; year?: YearValues | undefined } | undefined;
  onDone: () => void;
}

export function Onboarding({ db, catalog, existingSubjects, initial, onDone }: Props) {
  const now = useNow();
  const today = useToday();
  const [step, setStep] = useState(0);
  const [firstName, setFirstName] = useState(initial?.firstName ?? "");
  const [nameError, setNameError] = useState<string>();
  const [school, setSchool] = useState<SchoolValues>(initial?.school ?? { cantonKey: "", schoolTypeKey: "", customSchoolName: "" });
  const [schoolErrors, setSchoolErrors] = useState<SchoolErrors>({});
  const [year, setYear] = useState<YearValues>(() => initial?.year ?? { label: suggestYearLabel(today), start: "", end: "", periods: [] });
  const [yearErrors, setYearErrors] = useState<YearErrors>({});
  const picks = useMemo(() => catalogPicks(catalog.schoolTypes.get(school.schoolTypeKey), school.gradeLevel, existingSubjects), [catalog, school.schoolTypeKey, school.gradeLevel, existingSubjects]);
  const [selection, setSelection] = useState<SubjectSelection>({ picked: {}, created: [] });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);

  // Nouvelle étape : retour en haut de l'écran, focus sur son titre (lecteurs d'écran, clavier) ;
  // rien au tout premier affichage
  useEffect(() => {
    if (started.current) {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    started.current = true;
  }, [step]);

  const info = STEPS[step] as (typeof STEPS)[number];
  const last = step === STEPS.length - 1;

  function next() {
    if (step === 0) {
      const checked = checkFirstName(firstName);
      if (!checked.ok) return setNameError(checked.error);
      setNameError(undefined);
    }
    if (step === 1 || step === 2) {
      const checked = checkSchool(catalog, school);
      const errors = checked.ok ? {} : checked.errors;
      const relevant: SchoolErrors = step === 1 ? { ...(errors.cantonKey === undefined ? {} : { cantonKey: errors.cantonKey }), ...(errors.schoolTypeKey === undefined ? {} : { schoolTypeKey: errors.schoolTypeKey }) } : errors;
      setSchoolErrors(relevant);
      if (Object.keys(relevant).length > 0) return;
      // Matières suggérées (re)cochées quand on arrive avec un nouveau type ou degré
      if (step === 2) setSelection(initialSelection(picks, true));
    }
    if (step === 3 || step === 4) {
      const checked = checkYear(year);
      const errors = checked.ok ? {} : checked.errors;
      const relevant: YearErrors = step === 3 ? { ...(errors.label === undefined ? {} : { label: errors.label }), ...(errors.start === undefined ? {} : { start: errors.start }), ...(errors.end === undefined ? {} : { end: errors.end }) } : errors;
      setYearErrors(relevant);
      if (Object.keys(relevant).length > 0) return;
    }
    setStep(step + 1);
  }

  async function finish() {
    setSaving(true);
    setSaveError(undefined);
    try {
      await completeSetup(db, buildSetupDraft(catalog, { firstName, school, year, subjects: selectedChoices(picks, selection) }), timestampOf(now));
      onDone();
    } catch (error) {
      setSaveError(setupErrorMessage(error));
      setSaving(false);
    }
  }

  return (
    <div className={styles.onboarding}>
      <header className={styles.top}>
        {step > 0 ? (
          <button type="button" className={styles.back} aria-label={t("setup.back")} disabled={saving} onClick={() => setStep(step - 1)}>
            <span aria-hidden="true" className={styles.arrow} />
          </button>
        ) : (
          <span className={styles.backPlaceholder} />
        )}
        <div className={styles.progress}>
          <div className={styles.bar} aria-hidden="true">
            <span style={{ width: `${String(((step + 1) / STEPS.length) * 100)}%` }} />
          </div>
          <p className={styles.stepLabel}>{t("setup.step", { n: step + 1, total: STEPS.length })}</p>
        </div>
      </header>

      <form
        className={styles.body}
        aria-labelledby="setup-title"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (last) void finish();
          else next();
        }}
      >
        <span className={styles.stepIcon} aria-hidden="true">{info.icon}</span>
        {/* Nom accessible sans le découpage visuel (certains lecteurs ajoutent un espace entre les morceaux) */}
        <h1 id="setup-title" ref={heading} tabIndex={-1} className={styles.title} aria-label={plainText(t(info.title))}>
          <Emphasis text={t(info.title)} />
        </h1>
        <p className={styles.text}>{t(info.text)}</p>

        {step === 0 && (
          <TextField label={t("setup.name.label")} hint={t("setup.name.hint")} placeholder={t("setup.name.placeholder")} value={firstName} maxLength={MAX_FIRST_NAME * 2} autoComplete="given-name" error={nameError} onChange={(e) => setFirstName(e.target.value)} />
        )}
        {step === 1 && <CantonTypeFields catalog={catalog} values={school} onChange={setSchool} errors={schoolErrors} />}
        {step === 2 && (
          <>
            <SchoolGradeFields catalog={catalog} values={school} onChange={setSchool} errors={schoolErrors} />
            <RulesCard catalog={catalog} values={school} />
          </>
        )}
        {step === 3 && <YearDatesFields values={year} onChange={setYear} errors={yearErrors} />}
        {step === 4 && <PeriodsFields values={year} onChange={setYear} errors={yearErrors} />}
        {step === 5 && (
          <>
            <SubjectPicker picks={picks} selection={selection} onChange={setSelection} />
            {existingSubjects.length > 0 && <p className={styles.note}>{t("setup.subjects.keepExisting", { count: existingSubjects.length })}</p>}
          </>
        )}

        {saveError !== undefined && <p role="alert" className={styles.error}>{saveError}</p>}

        <div className={styles.footer}>
          {last ? (
            <Button type="submit" block busy={saving} busyLabel={t("setup.saving")}>
              {t("setup.finish", { count: selectedChoices(picks, selection).length + existingSubjects.length })}
            </Button>
          ) : (
            <Button type="submit" block>{step === 0 && firstName.trim() === "" ? t("setup.skip") : t("setup.continue")}</Button>
          )}
          <p className={styles.footnote}>{t("setup.editLater")}</p>
        </div>
      </form>
    </div>
  );
}
