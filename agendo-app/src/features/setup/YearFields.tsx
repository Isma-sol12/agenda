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
import { DateField } from "../../ui/components/DateField";
import { tryLocalDate } from "../../domain/dates";
import { TextField } from "../../ui/components/TextField";
import { MAX_YEAR_LABEL, PERIOD_COUNT_CHOICES, resizePeriods, type YearErrors, type YearValues } from "./setup";
import styles from "./Setup.module.css";

interface Props {
  values: YearValues;
  onChange: (values: YearValues) => void;
  errors: YearErrors;
}

export function YearDatesFields({ values, onChange, errors }: Props) {
  // Dates de l'année changées et complètes : les périodes déjà choisies sont redécoupées (à ajuster
  // ensuite). Pendant la saisie (date incomplète), les périodes ne sont pas touchées.
  const update = (next: Pick<YearValues, "start" | "end">) => {
    const merged = { ...values, ...next };
    const complete = tryLocalDate(merged.start) !== undefined && tryLocalDate(merged.end) !== undefined;
    onChange(values.periods.length === 0 || !complete ? merged : { ...merged, periods: resizePeriods(merged, values.periods.length) });
  };
  return (
    <>
      <TextField label={t("setup.year.label")} hint={t("setup.year.labelHint")} value={values.label} maxLength={MAX_YEAR_LABEL * 2} autoComplete="off" error={errors.label} onChange={(e) => onChange({ ...values, label: e.target.value })} />
      {/* Une seule aide de format pour les deux champs, reliée au groupe (lecteurs d'écran) */}
      <div role="group" aria-describedby="year-dates-hint" className={styles.dates}>
        <DateField label={t("setup.year.start")} hint={false} value={values.start} error={errors.start} onChange={(start) => update({ start, end: values.end })} />
        <DateField label={t("setup.year.end")} hint={false} value={values.end} error={errors.end} onChange={(end) => update({ start: values.start, end })} />
      </div>
      <div id="year-dates-hint">
        <p className={styles.note}>{t("common.dateHint")}</p>
        <p className={styles.note}>{t("setup.year.datesHint")}</p>
      </div>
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
                <DateField label={t("setup.periods.start")} hint={false} value={p.start} onChange={(v) => setPeriod(i, "start", v)} />
                <DateField label={t("setup.periods.end")} hint={false} value={p.end} onChange={(v) => setPeriod(i, "end", v)} />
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
