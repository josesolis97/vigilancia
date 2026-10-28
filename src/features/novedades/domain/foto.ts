/** Lado mayor maximo tras comprimir en el cliente (diseno: <= 1600 px). */
export const LADO_MAX_PX = 1600;
export const CALIDAD_JPEG = 0.7;
export const MAX_FOTOS = 10;
/** Limite del bucket `novedades` (el servidor lo vuelve a imponer). */
export const MAX_BYTES = 10 * 1024 * 1024;

const TIPOS_ACEPTADOS = ["image/jpeg", "image/png", "image/webp"];

export function esImagenAceptada(mime: string): boolean {
  return TIPOS_ACEPTADOS.includes(mime);
}

/** Dimensiones destino: el lado mayor no pasa de `max`, sin agrandar, misma proporcion. */
export function escalarA(
  ancho: number,
  alto: number,
  max: number = LADO_MAX_PX,
): { ancho: number; alto: number } {
  const mayor = Math.max(ancho, alto);
  if (mayor <= max) return { ancho, alto };
  const f = max / mayor;
  return {
    ancho: Math.max(1, Math.round(ancho * f)),
    alto: Math.max(1, Math.round(alto * f)),
  };
}
