/* =========================================================
   Champ d'heure sur 24 heures (« 8h15 ») — étape 3.3

   Le champ natif (type="time") suit la langue du téléphone (« 8:15 AM »
   sur un appareil en anglais) : ici, toujours 24 heures. Le texte tapé
   n'est JAMAIS reformaté pendant la frappe (« 101 » puis « 1015 ») ;
   il l'est en quittant le champ, si l'heure est valide. La valeur
   transmise est « HH:MM » dès qu'elle est valide, sinon le texte tapé
   (refusé ensuite par le contrôle du formulaire).
   ========================================================= */
import { useState } from "react";
import { DISPLAY_TIME_PATTERN, timeFieldText, timeFieldValue } from "../../domain/display-time";
import { t } from "../../i18n";
import { TextField } from "./TextField";

export interface TimeFieldProps {
  label: string;
  /** « HH:MM », ou texte en cours de saisie. */
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  /** Aide ; par défaut le format attendu ; `false` : aucune (champs répétés). */
  hint?: string | false;
}

export function TimeField({ label, value, onChange, error, hint = t("common.timeHint") }: TimeFieldProps) {
  const [text, setText] = useState(() => timeFieldText(value));
  // Valeur changée de l'extérieur (générateur de plages, réinitialisation) : texte repris.
  // `seen` suit la valeur que le texte représente : une saisie ne déclenche donc jamais ce cas.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(timeFieldText(value));
  }
  return (
    <TextField
      label={label}
      hint={hint === false ? undefined : hint}
      error={error}
      value={text}
      placeholder={DISPLAY_TIME_PATTERN}
      inputMode="text"
      autoComplete="off"
      maxLength={8}
      onChange={(e) => {
        setText(e.target.value);
        setSeen(timeFieldValue(e.target.value));
        onChange(timeFieldValue(e.target.value));
      }}
      onBlur={() => setText(timeFieldText(value))}
    />
  );
}
