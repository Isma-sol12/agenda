/* =========================================================
   Champs « école » : canton et type d'école, puis établissement et
   degré, et ce qu'Agendo sait des règles de cette école.

   Utilisés au premier lancement (deux étapes séparées : peu de
   questions à la fois) et dans les Réglages (une seule feuille).
   ========================================================= */
import { useState } from "react";
import type { ProfileCatalog } from "../../profiles/catalog";
import { resolveProfile } from "../../profiles/catalog";
import { t } from "../../i18n";
import { ChoiceGroup } from "../../ui/components/ChoiceGroup";
import { SelectField } from "../../ui/components/SelectField";
import { TextField } from "../../ui/components/TextField";
import { cantonChoices, gradeLevelChoices, MAX_SCHOOL_NAME, rulesSummary, rulesSummaryLines, schoolChoices, schoolTypeChoices, type SchoolErrors, type SchoolValues } from "./setup";
import styles from "./Setup.module.css";

/** Valeur de la liste pour « mon école n'est pas dans la liste ». */
const NOT_LISTED = "__notListed";

const TYPE_ICONS: Record<string, string> = { college: "🎓", ecg: "🧭", commerce: "💼", autre: "✏️" };

function typeIcon(key: string): string {
  const suffix = key.split("-").at(-1) as string;
  return TYPE_ICONS[suffix] ?? "🏫";
}

/** « 1re », « 2e », « 3e »… */
export function gradeLabel(level: number): string {
  return level === 1 ? t("setup.school.gradeFirst") : t("setup.school.gradeNth", { n: level });
}

interface FieldsProps {
  catalog: ProfileCatalog;
  values: SchoolValues;
  onChange: (values: SchoolValues) => void;
  errors: SchoolErrors;
}

export function CantonTypeFields({ catalog, values, onChange, errors }: FieldsProps) {
  const types = values.cantonKey === "" ? [] : schoolTypeChoices(catalog, values.cantonKey);
  return (
    <>
      <SelectField
        label={t("setup.school.canton")}
        placeholder={t("setup.school.cantonPlaceholder")}
        options={cantonChoices(catalog).map((c) => ({ value: c.key, label: c.label }))}
        value={values.cantonKey}
        error={errors.cantonKey}
        onChange={(e) => {
          const cantonKey = e.target.value;
          const next = schoolTypeChoices(catalog, cantonKey);
          // Un seul type possible (« Autre ») : il est sélectionné ; sinon l'élève choisit
          onChange({ ...values, cantonKey, schoolTypeKey: next.length === 1 ? (next[0]?.key as string) : "", schoolKey: undefined });
        }}
      />
      {types.length > 0 && (
        <ChoiceGroup
          legend={t("setup.school.type")}
          options={types.map((s) => ({ value: s.key, label: s.name, icon: typeIcon(s.key)}))}
          value={values.schoolTypeKey === "" ? undefined : values.schoolTypeKey}
          error={errors.schoolTypeKey}
          onChange={(schoolTypeKey) => onChange({ ...values, schoolTypeKey, schoolKey: undefined })}
        />
      )}
    </>
  );
}

export function SchoolGradeFields({ catalog, values, onChange, errors }: FieldsProps) {
  const schools = schoolChoices(catalog, values.cantonKey, values.schoolTypeKey);
  const type = catalog.schoolTypes.get(values.schoolTypeKey);
  // « Pas dans la liste » choisi : le champ du nom s'affiche, même vide (repris si un nom est déjà saisi)
  const [notListed, setNotListed] = useState(values.customSchoolName !== "");
  // Sans établissement dans le catalogue, seul le nom saisi est possible
  const selectValue = values.schoolKey ?? (schools.length === 0 || notListed ? NOT_LISTED : "");
  return (
    <>
      {schools.length > 0 && (
        <SelectField
          label={t("setup.school.school")}
          placeholder={t("setup.school.schoolPlaceholder")}
          options={[...schools.map((s) => ({ value: s.key, label: s.name })), { value: NOT_LISTED, label: t("setup.school.notListed") }]}
          value={selectValue}
          error={selectValue === NOT_LISTED ? undefined : errors.school}
          onChange={(e) => {
            const choice = e.target.value;
            setNotListed(choice === NOT_LISTED);
            onChange({ ...values, schoolKey: choice === NOT_LISTED || choice === "" ? undefined : choice, customSchoolName: choice === NOT_LISTED ? values.customSchoolName : "" });
          }}
        />
      )}
      {selectValue === NOT_LISTED && (
        <TextField
          label={t("setup.school.schoolName")}
          placeholder={t("setup.school.schoolNamePlaceholder")}
          value={values.customSchoolName}
          maxLength={MAX_SCHOOL_NAME * 2}
          autoComplete="off"
          error={errors.school}
          onChange={(e) => onChange({ ...values, schoolKey: undefined, customSchoolName: e.target.value })}
        />
      )}
      <ChoiceGroup
        legend={t("setup.school.grade")}
        variant="chips"
        options={gradeLevelChoices(type).map((n) => ({ value: n, label: gradeLabel(n) }))}
        value={values.gradeLevel}
        error={errors.gradeLevel}
        onChange={(gradeLevel) => onChange({ ...values, gradeLevel })}
      />
    </>
  );
}

/** Ce qu'Agendo sait des règles et des horaires de cette école (statuts réels, jamais « officiel » par défaut). */
export function RulesCard({ catalog, values }: { catalog: ProfileCatalog; values: SchoolValues }) {
  const resolved = resolveProfile(catalog, { cantonKey: values.cantonKey, schoolTypeKey: values.schoolTypeKey, schoolKey: values.schoolKey });
  if (!resolved.ok) return null;
  return (
    <section className={styles.rules} aria-labelledby="rules-title">
      <h2 id="rules-title" className={styles.rulesTitle}>{t("setup.rules.title")}</h2>
      <ul className={styles.rulesList}>
        {rulesSummaryLines(rulesSummary(resolved)).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
