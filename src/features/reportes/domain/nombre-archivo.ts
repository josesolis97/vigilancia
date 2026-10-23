const MAX_SLUG = 40;

/** Nombre del archivo descargado: solo [a-z0-9_.-], sin rutas ni caracteres de cabecera. */
export function nombreArchivoReporte(
  objetivo: string,
  desde: string,
  hasta: string,
): string {
  const slug = objetivo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG)
    .replace(/-+$/g, "");
  return `reporte-${slug || "objetivo"}-${desde}_${hasta}.pdf`;
}
