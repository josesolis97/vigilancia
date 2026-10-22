import { esHexValido, evaluarPrimario } from "./contraste";

type Resultado<T> =
  { ok: true; valor: T } | { ok: false; errores: Record<string, string> };

export type MarcaValidada = {
  nombreVisible: string | null;
  colorPrimario: string | null;
  colorAcento: string | null;
};

const FORMATO = "Usá el formato #RRGGBB (por ejemplo #1E3A5F).";

/** Valida y normaliza el formulario de marca. Vacio = usar el valor por defecto. */
export function validarMarca(
  crudo: Record<string, string | undefined>,
): Resultado<MarcaValidada> {
  const errores: Record<string, string> = {};
  const nombre = (crudo.nombre_visible ?? "").trim();
  if (nombre.length > 80) {
    errores.nombre_visible = "El nombre no puede superar los 80 caracteres.";
  }

  const primario = (crudo.color_primario ?? "").trim();
  if (primario) {
    if (!esHexValido(primario)) {
      errores.color_primario = FORMATO;
    } else {
      const e = evaluarPrimario(primario);
      if (!e.ok) errores.color_primario = e.motivos.join(" ");
    }
  }

  const acento = (crudo.color_acento ?? "").trim();
  if (acento && !esHexValido(acento)) errores.color_acento = FORMATO;

  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      nombreVisible: nombre || null,
      colorPrimario: primario ? primario.toLowerCase() : null,
      colorAcento: acento ? acento.toLowerCase() : null,
    },
  };
}

export const LOGO_MAX_BYTES = 512 * 1024;
const EXTENSION_POR_TIPO: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Mismas reglas que el bucket (mime y tamano); SVG excluido a proposito. */
export function validarLogo(archivo: {
  tipo: string;
  tamano: number;
}): { ok: true; extension: string } | { ok: false; error: string } {
  const extension = EXTENSION_POR_TIPO[archivo.tipo];
  if (!extension) {
    return { ok: false, error: "El logo debe ser PNG, JPG o WebP." };
  }
  if (archivo.tamano <= 0) {
    return { ok: false, error: "El archivo del logo está vacío." };
  }
  if (archivo.tamano > LOGO_MAX_BYTES) {
    return { ok: false, error: "El logo no puede superar los 512 KB." };
  }
  return { ok: true, extension };
}

export function urlPublicaLogo(
  baseSupabase: string,
  path: string | null,
): string | null {
  return path ? `${baseSupabase}/storage/v1/object/public/marca/${path}` : null;
}
