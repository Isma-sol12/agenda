/* Écran provisoire (lot 1) : chaque onglet affiche son titre et un message d'attente */
import { t, type TranslationKey } from "../i18n";
import styles from "./PlaceholderPage.module.css";

export function PlaceholderPage({ titleKey }: { titleKey: TranslationKey }) {
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className={styles.title}>{t(titleKey)}</h1>
      <div className={styles.card}>
        <strong>{t("placeholder.title")}</strong>
        <p>{t("placeholder.text")}</p>
      </div>
      <p className={styles.version}>{t("app.version", { version: __APP_VERSION__ })}</p>
    </section>
  );
}
