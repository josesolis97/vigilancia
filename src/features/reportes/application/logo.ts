import type { SupabaseClient } from "@supabase/supabase-js";

import type { LogoPdf } from "../ui/documento-reporte";

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const FIRMA_JPG = [0xff, 0xd8, 0xff];

const empieza = (bytes: Uint8Array, firma: number[]) =>
  firma.every((b, i) => bytes[i] === b);

/**
 * react-pdf solo dibuja PNG y JPEG. El bucket tambien admite WebP: ese logo se omite (el
 * encabezado muestra el nombre de la empresa) en vez de romper el reporte. Se mira la firma
 * del archivo, no la extension ni el mime declarado.
 */
export function detectarFormatoLogo(bytes: Uint8Array): "png" | "jpg" | null {
  if (empieza(bytes, FIRMA_PNG)) return "png";
  if (empieza(bytes, FIRMA_JPG)) return "jpg";
  return null;
}

/**
 * Logo de la empresa del usuario, descargado del bucket `marca` con SU sesion (politicas de
 * Storage por empresa). Cualquier problema devuelve null: un logo ausente o ilegible nunca
 * impide generar el reporte.
 */
export async function obtenerLogoPdf(
  supabase: SupabaseClient,
): Promise<LogoPdf | null> {
  try {
    const { data: marca } = await supabase
      .from("empresa_marca")
      .select("logo_path")
      .maybeSingle();
    const ruta = marca?.logo_path;
    if (typeof ruta !== "string" || ruta === "") return null;

    const { data } = await supabase.storage.from("marca").download(ruta);
    if (!data) return null; // sin archivo o sin permiso: Storage devuelve error y data nula

    const bytes = new Uint8Array(await data.arrayBuffer());
    const formato = detectarFormatoLogo(bytes);
    return formato ? { data: bytes, formato } : null;
  } catch {
    return null;
  }
}
