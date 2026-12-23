/* Chargé avant l'affichage : applique le choix clair ou sombre (src/app/theme.ts), sans laisser voir le fond du téléphone.
   Fichier à part : la politique de sécurité refuse les scripts écrits dans la page. */
try {
  const choice = localStorage.getItem("agendo-theme");
  if (choice === "light" || choice === "dark") document.documentElement.dataset.theme = choice;
} catch {
  // Stockage refusé : l'app démarre comme le téléphone
}
