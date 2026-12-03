/* =========================================================
   Choix des matières : suggestions du type d'école (exemples, à
   adapter), options, et matières créées par l'élève.

   - Une matière déjà présente n'est jamais proposée une seconde fois.
   - Toucher le rond d'une matière ouvre sa personnalisation (nom,
     couleur, icône) ; rien n'est écrit avant la validation finale.
   ========================================================= */
import { useMemo, useState, type CSSProperties } from "react";
import type { Color, Icon } from "../../domain/schemas/common";
import { loadCatalog } from "../../profiles/catalog";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { AppearanceFields } from "../subjects/AppearanceFields";
import {
  MAX_SUBJECT_NAME,
  subjectChoices,
  subjectName,
} from "../subjects/subjects";
import type { CatalogPick, SubjectChoice } from "./setup";
import styles from "./Setup.module.css";

/** Sélection en cours : matières du catalogue cochées (clé → réglages) et matières créées. */
export interface SubjectSelection {
  picked: Record<string, SubjectChoice>;
  created: SubjectChoice[];
}

/** Toutes les matières choisies, dans l'ordre des suggestions puis des créations. */
export function selectedChoices(
  picks: readonly CatalogPick[],
  selection: SubjectSelection,
): SubjectChoice[] {
  return [
    ...picks
      .filter((p) => !p.alreadyAdded && selection.picked[p.key] !== undefined)
      .map((p) => selection.picked[p.key] as SubjectChoice),
    ...selection.created,
  ];
}

/** Sélection de départ : les matières principales cochées (suggestions), les options non. */
export function initialSelection(
  picks: readonly CatalogPick[],
  preselectMain: boolean,
): SubjectSelection {
  const picked: Record<string, SubjectChoice> = {};
  for (const p of picks)
    if (preselectMain && p.main && !p.alreadyAdded)
      picked[p.key] = { catalogKey: p.key, color: p.color, icon: p.icon };
  return { picked, created: [] };
}

type Editing = { kind: "pick"; pick: CatalogPick } | { kind: "create" };

interface Props {
  picks: readonly CatalogPick[];
  selection: SubjectSelection;
  onChange: (selection: SubjectSelection) => void;
}

export function SubjectPicker({ picks, selection, onChange }: Props) {
  const [editing, setEditing] = useState<Editing>();
  const main = picks.filter((p) => p.main);
  const options = picks.filter((p) => !p.main);

  const toggle = (pick: CatalogPick, checked: boolean) => {
    const picked = Object.fromEntries(
      Object.entries(selection.picked).filter(([key]) => key !== pick.key),
    );
    if (checked)
      picked[pick.key] = {
        catalogKey: pick.key,
        color: pick.color,
        icon: pick.icon,
      };
    onChange({ ...selection, picked });
  };

  const row = (pick: CatalogPick) => {
    const choice = selection.picked[pick.key];
    const shown = choice ?? {
      catalogKey: pick.key,
      color: pick.color,
      icon: pick.icon,
    };
    const name = subjectName({
      catalogKey: pick.key,
      customName: shown.customName,
    });
    return (
      <li
        key={pick.key}
        className={styles.subjectRow}
        style={{ "--c": shown.color } as CSSProperties}
      >
        <label className={styles.subjectCheck}>
          <input
            type="checkbox"
            checked={pick.alreadyAdded || choice !== undefined}
            disabled={pick.alreadyAdded}
            onChange={(e) => toggle(pick, e.target.checked)}
          />
          <span className={styles.subjectName}>
            {name}
            {pick.alreadyAdded && (
              <small className={styles.subjectNote}>
                {t("setup.subjects.alreadyAdded")}
              </small>
            )}
          </span>
        </label>
        <button
          type="button"
          className={styles.dot}
          disabled={pick.alreadyAdded}
          aria-label={t("setup.subjects.customize", { name })}
          onClick={() => setEditing({ kind: "pick", pick })}
        >
          <span aria-hidden="true">{shown.icon}</span>
        </button>
      </li>
    );
  };

  return (
    <>
      {main.length > 0 && (
        <section aria-labelledby="picks-main">
          <h2 id="picks-main" className={styles.sectionTitle}>
            {t("setup.subjects.suggested")}
          </h2>
          <ul className={styles.subjectList}>{main.map(row)}</ul>
        </section>
      )}
      {options.length > 0 && (
        <section aria-labelledby="picks-options">
          <h2 id="picks-options" className={styles.sectionTitle}>
            {t("setup.subjects.options")}
          </h2>
          <ul className={styles.subjectList}>{options.map(row)}</ul>
        </section>
      )}
      <section aria-labelledby="picks-created">
        <h2 id="picks-created" className={styles.sectionTitle}>
          {t("setup.subjects.created")}
        </h2>
        {selection.created.length > 0 && (
          <ul className={styles.subjectList}>
            {selection.created.map((c, index) => (
              <li
                key={`${c.customName as string}-${String(index)}`}
                className={styles.subjectRow}
                style={{ "--c": c.color } as CSSProperties}
              >
                <span className={styles.dot} aria-hidden="true">
                  {c.icon}
                </span>
                <span className={styles.subjectName}>{c.customName}</span>
                <Button
                  variant="ghost"
                  aria-label={t("setup.subjects.remove", {
                    name: c.customName as string,
                  })}
                  onClick={() =>
                    onChange({
                      ...selection,
                      created: selection.created.filter((_, i) => i !== index),
                    })
                  }
                >
                  {t("setup.subjects.removeShort")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button
          variant="secondary"
          block
          onClick={() => setEditing({ kind: "create" })}
        >
          {t("subjects.add")}
        </Button>
      </section>
      {editing !== undefined && (
        <SubjectSheet
          editing={editing}
          initial={
            editing.kind === "pick"
              ? (selection.picked[editing.pick.key] ?? {
                  catalogKey: editing.pick.key,
                  color: editing.pick.color,
                  icon: editing.pick.icon,
                })
              : undefined
          }
          onCancel={() => setEditing(undefined)}
          onDone={(choice) => {
            setEditing(undefined);
            if (editing.kind === "pick")
              onChange({
                ...selection,
                picked: { ...selection.picked, [editing.pick.key]: choice },
              });
            else
              onChange({
                ...selection,
                created: [...selection.created, choice],
              });
          }}
        />
      )}
    </>
  );
}

function SubjectSheet({
  editing,
  initial,
  onCancel,
  onDone,
}: {
  editing: Editing;
  initial: SubjectChoice | undefined;
  onCancel: () => void;
  onDone: (choice: SubjectChoice) => void;
}) {
  const choices = useMemo(() => subjectChoices(loadCatalog()), []);
  const [name, setName] = useState(initial?.customName ?? "");
  const [color, setColor] = useState<Color>(
    initial?.color ?? (choices.colors[0] as Color),
  );
  const [icon, setIcon] = useState<Icon>(
    initial?.icon ?? (choices.icons[0] as Icon),
  );
  const [error, setError] = useState<string>();
  const catalogName =
    editing.kind === "pick"
      ? subjectName({ catalogKey: editing.pick.key })
      : undefined;

  const submit = () => {
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean === "" && catalogName === undefined)
      return setError(t("subjects.error.nameRequired"));
    if ([...clean].length > MAX_SUBJECT_NAME)
      return setError(
        t("subjects.error.nameTooLong", { max: MAX_SUBJECT_NAME }),
      );
    onDone({
      ...(editing.kind === "pick" ? { catalogKey: editing.pick.key } : {}),
      ...(clean === "" ? {} : { customName: clean }),
      color,
      icon,
    });
  };

  return (
    <Sheet
      open
      title={
        catalogName === undefined
          ? t("subjects.new")
          : t("setup.subjects.customizeTitle", { name: catalogName })
      }
      onClose={onCancel}
    >
      <form
        aria-label={catalogName ?? t("subjects.new")}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          // La feuille est dans un portail, mais l'événement React remonte quand même jusqu'au
          // formulaire de l'étape (ou des Réglages) : il ne doit pas l'envoyer.
          e.stopPropagation();
          submit();
        }}
      >
        <TextField
          label={t("subjects.name")}
          hint={
            catalogName === undefined
              ? t("subjects.nameHint")
              : t("setup.subjects.renameHint", { name: catalogName })
          }
          placeholder={catalogName ?? t("subjects.namePlaceholder")}
          value={name}
          maxLength={MAX_SUBJECT_NAME * 2}
          autoComplete="off"
          error={error}
          onChange={(e) => setName(e.target.value)}
        />
        <AppearanceFields
          choices={choices}
          color={color}
          icon={icon}
          onColor={setColor}
          onIcon={setIcon}
        />
        <div className={styles.actions}>
          <Button type="submit" block>
            {t("setup.subjects.apply")}
          </Button>
          <Button variant="secondary" block onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
