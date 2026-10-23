import {
  SinTurnoError,
  UbicacionError,
  type Posicion,
  type UbicacionConGate,
} from "@/features/fichaje/application/ubicacion-port";

export type MotivoNovedad =
  | "sin_turno_abierto"
  | "objetivo_distinto"
  | "tipo_inactivo"
  | "tipo_invalido"
  | "foto_requerida"
  | "texto_requerido"
  | "texto_demasiado_largo"
  | "ya_corregida"
  | "no_autorizado"
  | "error";

const MOTIVOS_DIRECTOS: MotivoNovedad[] = [
  "sin_turno_abierto",
  "objetivo_distinto",
  "tipo_inactivo",
  "tipo_invalido",
  "foto_requerida",
  "texto_requerido",
  "texto_demasiado_largo",
  "ya_corregida",
];

/** Traduce el mensaje de error de la RPC (registrar_novedad / corregir_novedad). */
export function motivoDeErrorNovedad(mensaje: string): MotivoNovedad {
  const directo = MOTIVOS_DIRECTOS.find((m) => mensaje.includes(m));
  if (directo) return directo;
  return /solo un guardia|solo supervisor|no accesible|no encontrada/.test(
    mensaje,
  )
    ? "no_autorizado"
    : "error";
}

export const MSG_NOVEDAD: Record<MotivoNovedad, string> = {
  sin_turno_abierto:
    "Necesitás tener un turno abierto para registrar una novedad.",
  objetivo_distinto: "Tu turno abierto es de otro objetivo.",
  tipo_inactivo: "Ese tipo de novedad ya no está disponible. Elegí otro.",
  tipo_invalido: "Ese tipo de novedad no existe. Elegí otro.",
  foto_requerida: "Este tipo de novedad exige al menos una foto.",
  texto_requerido: "Contá qué pasó.",
  texto_demasiado_largo:
    "El texto es demasiado largo (máximo 2000 caracteres).",
  ya_corregida: "Esa novedad ya fue corregida.",
  no_autorizado: "No tenés permiso para registrar esta novedad.",
  error: "No se pudo registrar la novedad. Reintentá.",
};

/**
 * Lectura puntual de ubicacion para la novedad. Opcional: sin permiso o sin senal la
 * novedad igual se registra. Pasa por el gate (R3.5): sin turno ni se toca el GPS.
 */
export async function leerPosicionParaNovedad(
  ubicacion: Pick<UbicacionConGate, "enTurno">,
): Promise<Posicion | null> {
  try {
    return await ubicacion.enTurno();
  } catch (e) {
    if (e instanceof SinTurnoError || e instanceof UbicacionError) return null;
    return null;
  }
}
