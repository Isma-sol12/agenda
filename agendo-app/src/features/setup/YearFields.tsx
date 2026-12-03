/* =========================================================
   Champs « année scolaire » et « périodes »

   - Les dates de l'année sont celles que l'élève indique : Agendo n'a
     pas encore de calendrier officiel vérifié (aucune date inventée).
   - Nombre de périodes : choisi par l'élève (aucun n'est imposé ni
     présélectionné). Les dates proposées sont un découpage égal, à
     ajuster, et l'écran le dit.
   ========================================================= */
import { t } from "../../i18n";
import { ChoiceGroup } from "../../ui/components/ChoiceGroup";
import { TextField } from "../../ui/components/TextField";
import { MAX_YEAR_LABEL, PERIOD_COUNT_CHOICES, resizePeriods, type YearErrors, type YearValues } from "./setup";
import styles from "./Setup.module.css";

interface Props {
  values: YearValues;
  onChange: (values: YearValues) => void;
  errors: YearErrors;
}

export function YearDatesFields({ values, onChange, errors }: Props) {
  // Dates de l'année changées : les périodes déjà choisies sont redécoupées (à ajuster ensuite)
  const update = (next: Pick<YearValues, "start" | "end">) => {
    const merged = { ...values, ...next };
    onChange(values.periods.length === 0 ? merged : { ...merged, periods: resizePeriods(merged, values.periods.length) });
  };
  return (
    <>
      <TextField label={t("setup.year.label")} hint={t("setup.year.labelHint")} value={values.label} maxLength={MAX_YEAR_LABEL * 2} autoComplete="off" error={errors.label} onChange={(e) => onChange({ ...values, label: e.target.value })} />
      <div className={styles.dates}>
        <TextField label={t("setup.year.start")} type="date" value={values.start} error={errors.start} onChange={(e) => update({ start: e.target.value, end: values.end })} />
        <TextField label={t("setup.year.end")} type="date" value={values.end} error={errors.end} onChange={(e) => update({ start: values.start, end: e.target.value })} />
      </div>
      <p className={styles.note}>{t("setup.year.datesHint")}</p>
    </>
  );
}

export function PeriodsFields({ values, onChange, errors }: Props) {
  const count = values.periods.length;
  const setPeriod = (index: number, field: "start" | "end", value: string) =>
    onChange({ ...values, periods: values.periods.map((p, i) => (i === index ? { ...p, [field]: value } : p)) });
  return (
    <>
      <ChoiceGroup
        legend={t("setup.periods.count")}
        variant="chips"
        hint={t("setup.periods.countHint")}
        options={PERIOD_COUNT_CHOICES.map((n) => ({ value: n, label: String(n) }))}
        value={count === 0 ? undefined : count}
        error={errors.periods}
        onChange={(n) => onChange({ ...values, periods: resizePeriods(values, n) })}
      />
      {count > 0 && <p className={styles.note}>{t("setup.periods.splitHint")}</p>}
      <ol className={styles.periods}>
        {values.periods.map((p, i) => (
          <li key={p.id ?? `new-${String(i)}`}>
            <fieldset className={styles.period} aria-describedby={errors.periodFields?.[i] === undefined ? undefined : `period-error-${String(i)}`}>
              <legend className={styles.periodTitle}>{p.label ?? t("setup.periods.name", { n: i + 1 })}</legend>
              <div className={styles.dates}>
                <TextField label={t("setup.periods.start")} type="date" value={p.start} onChange={(e) => setPeriod(i, "start", e.target.value)} />
                <TextField label={t("setup.periods.end")} type="date" value={p.end} onChange={(e) => setPeriod(i, "end", e.target.value)} />
              </div>
              {errors.periodFields?.[i] !== undefined && (
                <p id={`period-error-${String(i)}`} role="alert" className={styles.error}>{errors.periodFields[i]}</p>
              )}
            </fieldset>
          </li>
        ))}
      </ol>
    </>
  );
}
