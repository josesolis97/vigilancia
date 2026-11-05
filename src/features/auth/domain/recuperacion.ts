/** Reglas puras del flujo «Olvidé mi contraseña». */

/** Minutos que dura la sesion abierta por el enlace del mail para elegir la clave nueva. */
export const VENTANA_RECUPERACION_MIN = 15;

type EntradaAmr = { method?: unknown; timestamp?: unknown };

/**
 * true si la sesion se abrio con el enlace de recuperacion (GoTrue la marca con amr `otp`)
 * hace menos de VENTANA_RECUPERACION_MIN. Una sesion de login con clave NO sirve para
 * elegir una clave nueva sin la actual.
 */
export function esSesionDeRecuperacion(
  amr: unknown,
  ahoraSeg: number = Math.floor(Date.now() / 1000),
  ventanaMin = VENTANA_RECUPERACION_MIN,
): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((e: EntradaAmr) => {
    if (e?.method !== "otp" || typeof e.timestamp !== "number") return false;
    const edad = ahoraSeg - e.timestamp;
    return edad >= -60 && edad <= ventanaMin * 60;
  });
}

/** Validacion minima del email del formulario (la real la hace GoTrue). */
export function normalizarEmail(crudo: unknown): string | null {
  if (typeof crudo !== "string") return null;
  const email = crudo.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }
  return email;
}
