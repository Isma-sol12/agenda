/* =========================================================
   Réglages : modifier la configuration (étape 3.1)

   Tout ce qui a été répondu au premier lancement se corrige ici, partie
   par partie, sans réinitialiser Agendo et sans perdre de matière, de
   cours, de devoir ni de note : prénom, école, année et périodes,
   matières du catalogue. Les règles affichées gardent leur statut réel.
   Sauvegarde (3.2) : date du dernier export, accès à l'écran Sauvegarde.
   ========================================================= */
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useDatabase } from "../../app/database";
import { RescueNotice } from "../../app/RescueNotice";
import { useToday } from "../../app/clock";
import type { ReadyDatabase } from "../../db/open";
import type { Theme } from "../../domain/schemas/settings";
import type { StudentProfile } from "../../domain/schemas/student";
import { loadCatalog, type ProfileCatalog } from "../../profiles/catalog";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Card } from "../../ui/components/Card";
import { ChoiceGroup } from "../../ui/components/ChoiceGroup";
import { EmptyState, ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { gradeLabel } from "./SchoolFields";
import { NameSheet, SchoolSheet, SubjectsSheet, YearSheet } from "./SettingsSheets";
import { settingsInputOf, setupErrorMessage } from "./save";
import { OTHER_CANTON } from "./setup";
import { useConfiguration, type Configuration } from "./useConfiguration";
import { formatWhen } from "../backup/backup";
import { BACKUP_PATH } from "../backup/BackupReminder";
import { SCHEDULE_SETTINGS_PATH } from "../schedule/SchedulePage";
import buttonStyles from "../../ui/components/Button.module.css";
import styles from "./Setup.module.css";

/** Résumé lisible de l'école enregistrée. */
export function schoolSummary(catalog: ProfileCatalog, profile: StudentProfile): { name: string; detail: string } {
  const name = profile.schoolKey === undefined ? (profile.customSchoolName as string) : (catalog.schools.get(profile.schoolKey)?.name ?? profile.schoolKey);
  const canton = profile.cantonKey === OTHER_CANTON ? t("setup.school.otherCanton") : (catalog.cantons.get(profile.cantonKey)?.name ?? profile.cantonKey);
  const type = catalog.schoolTypes.get(profile.schoolTypeKey)?.name ?? profile.schoolTypeKey;
  return { name, detail: t("settings.school.detail", { type, grade: gradeLabel(profile.gradeLevel), canton }) };
}

export function SettingsPage() {
  const db = useDatabase();
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className={styles.pageTitle}>{t("settings.title")}</h1>
      {db.status === "loading" && <LoadingState label={t("db.opening")} />}
      {db.status === "rescue" && <RescueNotice rescue={db} />}
      {db.status === "ready" && <SettingsContent db={db} />}
    </section>
  );
}

type Editing = "name" | "school" | "year" | "subjects" | undefined;

function Row({ icon, title, value, action }: { icon: string; title: string; value: string; action: ReactNode }) {
  return (
    <Card>
      <div className={styles.row}>
        <span className={styles.rowIcon} aria-hidden="true">{icon}</span>
        <div className={styles.rowText}>
          <h2 className={styles.rowTitle}>{title}</h2>
          <p className={styles.rowValue}>{value}</p>
        </div>
        {action}
      </div>
    </Card>
  );
}

function SettingsContent({ db }: { db: ReadyDatabase }) {
  const { state, retry } = useConfiguration(db);
  const catalog = useMemo(() => loadCatalog(), []);
  const today = useToday();
  const toast = useToast();
  const [editing, setEditing] = useState<Editing>();

  if (state.status === "loading") return <LoadingState label={t("settings.loading")} />;
  if (state.status === "error") return <ErrorState message={t("setup.error.load")} onRetry={retry} />;
  const config: Configuration = state.data;
  const { profile, year, periods, subjects } = config;
  if (profile === undefined) return <EmptyState title={t("settings.notConfigured.title")} text={t("settings.notConfigured.text")} />;

  const school = schoolSummary(catalog, profile);
  // Le nom accessible commence par le texte visible (« Modifier… », « Ajouter… ») : commande vocale possible
  const edit = (what: Exclude<Editing, undefined>, label: string, visible = t("settings.edit")) => (
    <Button variant="secondary" aria-label={label} onClick={() => setEditing(what)}>{visible}</Button>
  );
  const cancel = () => setEditing(undefined);
  const saved = () => {
    setEditing(undefined);
    toast.show(t("settings.saved"));
  };

  async function chooseTheme(theme: Theme) {
    try {
      // Lus et écrits d'un seul bloc : les autres réglages ne reviennent jamais en arrière
      await db.transaction(async () => {
        await db.repositories.settings.save({ ...settingsInputOf(await db.repositories.settings.get()), theme });
      });
    } catch (error) {
      toast.show(setupErrorMessage(error));
    }
  }

  return (
    <>
      <p className={styles.note}>{t("settings.intro")}</p>
      <div className={styles.settings}>
        <ChoiceGroup
          legend={t("settings.theme.title")}
          variant="chips"
          options={(["auto", "light", "dark"] as const).map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
          value={config.settings?.theme ?? "auto"}
          onChange={(theme) => void chooseTheme(theme)}
          hint={t("settings.theme.hint")}
        />
        <Row icon="👋" title={t("settings.name.title")} value={profile.firstName ?? t("settings.name.empty")} action={edit("name", t("settings.name.edit"))} />
        <Row icon="🏫" title={t("settings.school.title")} value={`${school.name} · ${school.detail}`} action={edit("school", t("settings.school.edit"))} />
        <Row
          icon="🎒"
          title={t("settings.year.title")}
          value={year === undefined ? t("settings.year.none") : t("settings.year.value", { label: year.label, count: periods.length })}
          action={year === undefined ? edit("year", t("settings.year.add"), t("settings.add")) : edit("year", t("settings.year.edit"))}
        />
        <Row
          icon="📚"
          title={t("settings.subjects.title")}
          value={t("subjects.count", { count: subjects.length })}
          action={edit("subjects", t("settings.subjects.add"), t("settings.add"))}
        />
        <Link className={styles.textLink} to="/subjects">{t("settings.subjects.see")}</Link>
        <Row
          icon="🗓️"
          title={t("settings.schedule.title")}
          value={t("settings.schedule.value")}
          action={
            <Link to={SCHEDULE_SETTINGS_PATH} className={`${buttonStyles.button} ${buttonStyles.secondary}`} aria-label={t("settings.schedule.open")}>
              {t("settings.backup.openShort")}
            </Link>
          }
        />
        <Row
          icon="💾"
          title={t("settings.backup.title")}
          value={config.settings?.lastBackupAt === undefined ? t("backup.last.never") : t("backup.last.value", { when: formatWhen(config.settings.lastBackupAt) })}
          action={
            <Link to={BACKUP_PATH} className={`${buttonStyles.button} ${buttonStyles.secondary}`} aria-label={t("settings.backup.open")}>
              {t("settings.backup.openShort")}
            </Link>
          }
        />
        <p className={styles.note}>{t("settings.noReset")}</p>
      </div>

      {editing === "name" && <NameSheet db={db} profile={profile} onClose={cancel} onSaved={saved} />}
      {editing === "school" && <SchoolSheet db={db} profile={profile} catalog={catalog} onClose={cancel} onSaved={saved} />}
      {editing === "year" && <YearSheet db={db} year={year} periods={periods} today={today} onClose={cancel} onSaved={saved} />}
      {editing === "subjects" && <SubjectsSheet db={db} profile={profile} catalog={catalog} subjects={subjects} onClose={cancel} onSaved={saved} />}
    </>
  );
}
