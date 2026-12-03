/* =========================================================
   Champ de date au format suisse « JJ.MM.AAAA » (étape 3.1)

   Le champ natif (type="date") suit la langue du téléphone (MM/JJ/AAAA
   sur un appareil en anglais) : ici, l'affichage est TOUJOURS jour,
   mois, année. La valeur transmise est la date « AAAA-MM-JJ » dès
   qu'elle est complète et valide, sinon le texte tapé (refusé ensuite
   par le contrôle du formulaire). Clavier numérique avec séparateur.
   ========================================================= */
import { dateFieldText, dateFieldValue, DISPLAY_DATE_PATTERN } from "../../domain/display-date";
import { t } from "../../i18n";
import { TextField } from "./TextField";

export interface DateFieldProps {
  label: string;
  /** « AAAA-MM-JJ », ou texte en cours de saisie. */
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  /** Aide ; par défaut le format attendu avec un exemple ; `false` : aucune (champs répétés). */
  hint?: string | false;
}

export function DateField({ label, value, onChange, error, hint = t("common.dateHint") }: DateFieldProps) {
  return (
    <TextField
      label={label}
      hint={hint === false ? undefined : hint}
      error={error}
      value={dateFieldText(value)}
      placeholder={DISPLAY_DATE_PATTERN}
      inputMode="decimal"
      autoComplete="off"
      maxLength={10}
      onChange={(e) => onChange(dateFieldValue(e.target.value))}
    />
  );
}
