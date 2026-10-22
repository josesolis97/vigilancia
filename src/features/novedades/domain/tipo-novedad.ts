export const GRAVEDADES = ["info", "media", "alta", "critica"] as const;
export type Gravedad = (typeof GRAVEDADES)[number];

export const ETIQUETA_GRAVEDAD: Record<Gravedad, string> = {
  info: "Informativa",
  media: "Media",
  alta: "Alta",
  critica: "Crítica",
};

export type DatosTipoNovedad = {
  nombre: string;
  gravedad: Gravedad;
  requiere_foto: boolean;
};

export type ResultadoTipo =
  | { ok: true; valor: DatosTipoNovedad }
  | { ok: false; errores: Record<string, string> };

const NOMBRE_MAX = 80;

export function esGravedad(v: unknown): v is Gravedad {
  return GRAVEDADES.includes(v as Gravedad);
}

/** Valida el formulario de tipo de novedad (el CHECK/enum de DB repite estas reglas). */
export function validarTipoNovedad(
  d: Record<string, string | undefined>,
): ResultadoTipo {
  const errores: Record<string, string> = {};
  const nombre = (d.nombre ?? "").trim();
  if (!nombre) errores.nombre = "El nombre es obligatorio.";
  else if (nombre.length > NOMBRE_MAX) {
    errores.nombre = `El nombre admite hasta ${NOMBRE_MAX} caracteres.`;
  }
  if (!esGravedad(d.gravedad)) errores.gravedad = "Elegí una gravedad.";
  if (Object.keys(errores).length > 0 || !esGravedad(d.gravedad)) {
    return { ok: false, errores };
  }
  return {
    ok: true,
    valor: {
      nombre,
      gravedad: d.gravedad,
      requiere_foto: d.requiere_foto === "on",
    },
  };
}

/** Tipos que se ofrecen al registrar: solo activos, ordenados por nombre. */
export function tiposSeleccionables<
  T extends { nombre: string; activo: boolean },
>(tipos: readonly T[]): T[] {
  return tipos
    .filter((t) => t.activo)
    .sort((a, b) =>
      a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }),
    );
}
