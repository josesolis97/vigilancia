/** Iniciales (max. 2) de un nombre para avatares; "?" si no hay texto. */
export function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "?";
  return palabras
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}
