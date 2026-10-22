import {
  SinTurnoError,
  UbicacionError,
  type Posicion,
  type UbicacionConGate,
} from "@/features/fichaje/application/ubicacion-port";

import type {
  SubidorAdjuntos,
  ResultadoSubida,
} from "../infrastructure/subidor-adjuntos";

export type DatosNovedadEnvio = {
  /** UUID del cliente: clave de idempotencia (R6.4). */
  id: string;
  objetivoId: string;
  tipoId: string;
  texto: string;
  dispositivoEn: string;
  /** Lectura puntual opcional (null = sin ubicacion). */
  posicion: Posicion | null;
};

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

export type ResultadoRegistro =
  | { ok: true; novedadId: string; empresaId: string }
  | { ok: false; motivo: MotivoNovedad };

export type RegistrarNovedad = (
  datos: DatosNovedadEnvio & { adjuntosDeclarados: number },
) => Promise<ResultadoRegistro>;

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

export type FotoPendiente = {
  adjuntoId: string;
  foto: Blob;
  motivo: Extract<ResultadoSubida, { ok: false }>["motivo"];
};

export type ResultadoEnvio =
  | {
      ok: true;
      novedadId: string;
      empresaId: string;
      pendientes: FotoPendiente[];
    }
  | { ok: false; motivo: MotivoNovedad };

async function subirTodas(
  subidor: SubidorAdjuntos,
  empresaId: string,
  novedadId: string,
  fotos: { adjuntoId: string; foto: Blob }[],
): Promise<FotoPendiente[]> {
  const pendientes: FotoPendiente[] = [];
  // En serie y en orden: en una conexion mala, mejor terminar una foto que repartir el ancho.
  for (const f of fotos) {
    const r = await subidor.subir({ empresaId, novedadId, ...f });
    if (!r.ok) pendientes.push({ ...f, motivo: r.motivo });
  }
  return pendientes;
}

/**
 * Registra la novedad (declarando cuantas fotos van) y despues sube cada foto. Si una foto
 * falla, la novedad queda registrada y la foto pendiente se puede reintentar con su UUID.
 */
export async function enviarNovedad(p: {
  datos: DatosNovedadEnvio;
  fotos: Blob[];
  registrar: RegistrarNovedad;
  subidor: SubidorAdjuntos;
  nuevoId?: () => string;
}): Promise<ResultadoEnvio> {
  const nuevoId = p.nuevoId ?? (() => crypto.randomUUID());
  const registro = await p.registrar({
    ...p.datos,
    adjuntosDeclarados: p.fotos.length,
  });
  if (!registro.ok) return registro;
  const pendientes = await subirTodas(
    p.subidor,
    registro.empresaId,
    registro.novedadId,
    p.fotos.map((foto) => ({ adjuntoId: nuevoId(), foto })),
  );
  return {
    ok: true,
    novedadId: registro.novedadId,
    empresaId: registro.empresaId,
    pendientes,
  };
}

export function reintentarFotos(p: {
  empresaId: string;
  novedadId: string;
  pendientes: FotoPendiente[];
  subidor: SubidorAdjuntos;
}): Promise<FotoPendiente[]> {
  return subirTodas(p.subidor, p.empresaId, p.novedadId, p.pendientes);
}
