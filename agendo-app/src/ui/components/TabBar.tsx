/* =========================================================
   Barre d'onglets : 5 onglets, liens de navigation accessibles
   (l'onglet actif est annoncé aux lecteurs d'écran via aria-current).

   Barre noire flottante (Horaire validé, décembre 2026) : seul l'onglet
   actif montre son nom, dans une pastille blanche qui glisse d'un onglet
   à l'autre. Elle ne change jamais pendant un défilement : sur iPhone, une
   barre qui se réduisait bloquait le doigt (constaté par Bao).
   Les positions sont mesurées : le téléphone peut agrandir le texte sans
   agrandir les boîtes.
   Pastille facultative : le nombre est visible, la phrase complète est lue.
   ========================================================= */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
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

/** Dimensions de la barre (pixels) : marge intérieure, onglet fermé, place de l'icône autour du nom. */
const PADDING = 8;
const CLOSED = 44;
const AROUND_LABEL = 54;
const LABEL_SIZE = 15;

export interface BarLayout {
  /** Position de chaque onglet, largeur de l'onglet actif. */
  x: number[];
  open: number;
}

/** Onglets répartis sur la largeur ; `active` = -1 : aucun onglet ouvert. */
export function barLayout(width: number, count: number, active: number, labelWidth: number): BarLayout {
  const open = active < 0 ? CLOSED : labelWidth + AROUND_LABEL;
  const gap = (width - 2 * PADDING - open - (count - 1) * CLOSED) / (count - 1);
  return { open, x: Array.from({ length: count }, (_, i) => PADDING + i * (CLOSED + gap) + (active >= 0 && i > active ? open - CLOSED : 0)) };
}

export function TabBar({ items, ariaLabel }: { items: TabItem[]; ariaLabel: string }) {
  const { pathname } = useLocation();
  const bar = useRef<HTMLElement>(null);
  const active = items.findIndex((item) => item.to === pathname);

  useLayoutEffect(() => {
    const nav = bar.current as HTMLElement;
    const place = () => {
      const width = nav.clientWidth;
      const links = [...nav.querySelectorAll<HTMLElement>("a")];
      const label = links[active]?.querySelector<HTMLElement>("[data-label]");
      let labelWidth = 0;
      if (label) {
        label.style.fontSize = "";
        const room = width - 2 * PADDING - (links.length - 1) * CLOSED - AROUND_LABEL;
        if (label.offsetWidth > room) label.style.fontSize = `${((LABEL_SIZE * room) / label.offsetWidth) * 0.98}px`;
        labelWidth = label.offsetWidth;
      }
      const { x, open } = barLayout(width, links.length, active, labelWidth);
      links.forEach((link, i) => { link.style.transform = `translateX(${String(x[i])}px)`; });
      nav.style.setProperty("--open", `${String(open)}px`);
      nav.style.setProperty("--x", `${String(x[active] ?? PADDING)}px`);
    };
    place();
    // Rotation, texte agrandi, police chargée après coup
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    for (const label of nav.querySelectorAll("[data-label]")) observer.observe(label);
    return () => observer.disconnect();
  }, [active, items.length]);

  return (
    <nav ref={bar} className={styles.bar} aria-label={ariaLabel}>
      {active >= 0 && <span className={styles.thumb} aria-hidden="true" />}
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end className={({ isActive }) => `${styles.tab} ${isActive ? styles.active : ""}`}>
          <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
            {item.icon}
          </svg>
          {item.badge !== undefined && item.badge.count > 0 && (
            <span className={styles.count} aria-hidden="true">
              {item.badge.count > BADGE_MAX ? `${String(BADGE_MAX)}+` : item.badge.count}
            </span>
          )}
          <span className={styles.label} data-label="">{item.label}</span>
          {item.badge !== undefined && item.badge.count > 0 && <span className={styles.srOnly}>{item.badge.label}</span>}
        </NavLink>
      ))}
    </nav>
  );
}
