/* Court extrait d'une description (messages, noms accessibles) : première ligne, 40 caractères au plus. */
export const EXCERPT_MAX = 40;

export function excerpt(text: string): string {
  const end = text.indexOf("\n");
  const first = end === -1 ? text : text.slice(0, end);
  const chars = [...first];
  return chars.length > EXCERPT_MAX ? `${chars.slice(0, EXCERPT_MAX - 1).join("").trimEnd()}…` : first;
}
