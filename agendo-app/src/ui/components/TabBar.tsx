/* =========================================================
   Barre d'onglets : 5 onglets, liens de navigation accessibles
   (l'onglet actif est annoncé aux lecteurs d'écran via aria-current)
   ========================================================= */
import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";
import styles from "./TabBar.module.css";

export interface TabItem {
  to: string;
  label: string;
  icon: ReactNode; // contenu SVG de l'icône
}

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
          </span>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
