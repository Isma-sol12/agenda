/* =========================================================
   Barre d'onglets : 5 onglets, liens de navigation accessibles
   (l'onglet actif est annoncé aux lecteurs d'écran via aria-current).
   Pastille facultative (maquette : compteur rose sur l'icône) : le
   nombre est visible, la phrase complète est lue.
   ========================================================= */
import { NavLink } from "react-router";
import type { ReactNode } from "react";
import styles from "./TabBar.module.css";

export interface TabItem {
  to: string;
  label: string;
  icon: ReactNode; // contenu SVG de l'icône
  /** Pastille (nombre affiché) et sa phrase pour les lecteurs d'écran ; absente ou 0 : rien. */
  badge?: { count: number; label: string } | undefined;
}

/** Au-delà, la pastille affiche « 99+ » (la phrase lue garde le nombre exact). */
export const BADGE_MAX = 99;

export function TabBar({ items, ariaLabel }: { items: TabItem[]; ariaLabel: string }) {
  return (
    <nav className={styles.bar} aria-label={ariaLabel}>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end
          className={({ isActive }) => `${styles.tab} ${isActive ? styles.active : ""}`}
        >
          <span className={styles.pill}>
            <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
              {item.icon}
            </svg>
            {item.badge !== undefined && item.badge.count > 0 && (
              <span className={styles.count} aria-hidden="true">
                {item.badge.count > BADGE_MAX ? `${String(BADGE_MAX)}+` : item.badge.count}
              </span>
            )}
          </span>
          {item.label}
          {item.badge !== undefined && item.badge.count > 0 && <span className={styles.srOnly}>{item.badge.label}</span>}
        </NavLink>
      ))}
    </nav>
  );
}
