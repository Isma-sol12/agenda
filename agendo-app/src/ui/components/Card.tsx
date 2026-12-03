/* =========================================================
   Carte Néon (maquettes : .carte) ; « accent » teinte la carte de la
   couleur d'une matière (variable --c, comme dans les maquettes).
   ========================================================= */
import type { CSSProperties, HTMLAttributes } from "react";
import styles from "./Card.module.css";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  accent?: string;
}

export function Card({ accent, className, style, children, ...rest }: CardProps) {
  const classes = [styles.card, accent === undefined ? undefined : styles.accent, className].filter(Boolean).join(" ");
  const merged = accent === undefined ? style : ({ ...style, "--c": accent } as CSSProperties);
  return (
    <div {...rest} className={classes} style={merged}>
      {children}
    </div>
  );
}
