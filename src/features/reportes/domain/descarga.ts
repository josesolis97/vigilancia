import { sumarDias } from "@/shared/tiempo/rango";

/** Nombre sugerido por el servidor; solo se acepta uno inofensivo (sin rutas ni espacios). */
export function nombreDeContentDisposition(
  cabecera: string | null,
  porDefecto: string,
): string {
  const m = /filename="([A-Za-z0-9_.-]+)"/.exec(cabecera ?? "");
  return m && !m[1].includes("..") ? m[1] : porDefecto;
}

/** Mensaje para el usuario segun la respuesta del endpoint del reporte. */
export function mensajeDeErrorReporte(
  status: number,
  cuerpo: Record<string, unknown> | null,
): string {
  const mensaje =
    typeof cuerpo?.mensaje === "string" ? cuerpo.mensaje : undefined;
  switch (status) {
    case 400:
      return mensaje ?? "Revisá las fechas del rango.";
    case 401:
      return "Tu sesión venció. Volvé a iniciar sesión.";
    case 403:
      return "No tenés permiso para generar reportes.";
    case 404:
      return "No encontramos ese objetivo.";
    default:
      return "No pudimos generar el reporte. Reintentá en unos segundos.";
  }
}

/** Ultimos 7 dias terminando hoy (dia local de la empresa). */
export function rangoPorDefecto(hoy: string): { desde: string; hasta: string } {
  return { desde: sumarDias(hoy, -6), hasta: hoy };
}
