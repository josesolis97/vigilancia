import { motivoDeError } from "@/features/fichaje/application/fichar";
import { motivoDeErrorNovedad } from "@/features/novedades/application/registrar";
import { motivoDeErrorEscaneo } from "@/features/rondas/application/escanear";

import type { Transporte } from "../application/procesador";
import { clasificarRespuesta, type ItemCola } from "../domain/cola";

type ErrorRpc = { message: string; code?: string | null };

/** Subconjunto de supabase-js que usa la cola (inyectable en tests). */
export type ClienteTransporte = {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{
    data: unknown;
    error: ErrorRpc | null;
    /** HTTP status; 0 = no hubo respuesta (red). */
    status: number;
  }>;
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        cuerpo: Blob,
        opciones: { contentType: string; upsert: boolean },
      ): Promise<{ error: { message: string; statusCode?: string } | null }>;
      exists(path: string): Promise<{
        data: boolean | null;
        error: { message: string } | null;
      }>;
    };
  };
};

const REINTENTABLE = (motivo: string) =>
  ({ ok: false, clase: "reintentable", motivo }) as const;
const PERMANENTE = (motivo: string) =>
  ({ ok: false, clase: "permanente", motivo }) as const;

function motivoDe(item: ItemCola, mensaje: string, status: number): string {
  const m =
    item.tipo === "fichaje"
      ? motivoDeError(mensaje)
      : item.tipo === "escaneo"
        ? motivoDeErrorEscaneo(mensaje)
        : item.tipo === "novedad"
          ? motivoDeErrorNovedad(mensaje)
          : "adjunto_rechazado";
  return m === "error" && status === 403 ? "no_autorizado" : m;
}

async function llamarRpc(
  cliente: ClienteTransporte,
  item: ItemCola,
  fn: string,
  args: Record<string, unknown>,
) {
  try {
    const r = await cliente.rpc(fn, args);
    if (!r.error) return { ok: true as const, resultado: r.data };
    const clase = clasificarRespuesta({
      status: r.status,
      codigo: r.error.code,
    });
    return clase === "reintentable"
      ? REINTENTABLE(r.error.message)
      : PERMANENTE(motivoDe(item, r.error.message, r.status));
  } catch (e) {
    return REINTENTABLE(e instanceof Error ? e.message : "red");
  }
}

async function enviarAdjunto(
  cliente: ClienteTransporte,
  item: Extract<ItemCola, { tipo: "adjunto" }>,
  blob: Blob | undefined,
) {
  if (!blob) return PERMANENTE("foto_perdida");
  const { novedadId, empresaId } = item.payload;
  const ruta = `${empresaId}/${novedadId}/${item.id}.jpg`;
  const bucket = cliente.storage.from("novedades");
  try {
    const { error } = await bucket.upload(ruta, blob, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (error) {
      const status = Number(error.statusCode ?? 0);
      // Resubir un objeto que ya esta devuelve 409 o (por la politica de Storage que cuenta
      // los objetos de la novedad) 403. No es un rechazo si el objeto ya esta subido: un corte
      // despues de subir y antes de registrar lo dejaria huerfano para siempre.
      if (status === 403 || status === 409) {
        const { data, error: errorExiste } = await bucket.exists(ruta);
        if (errorExiste) return REINTENTABLE(errorExiste.message);
        if (!data) return PERMANENTE("storage_denegado");
      } else {
        const clase = clasificarRespuesta({ status });
        return clase === "reintentable"
          ? REINTENTABLE(error.message)
          : PERMANENTE("storage_rechazado");
      }
    }
  } catch (e) {
    return REINTENTABLE(e instanceof Error ? e.message : "red");
  }
  return llamarRpc(cliente, item, "registrar_adjunto", {
    p_id: item.id,
    p_novedad_id: novedadId,
    p_storage_path: ruta,
  });
}

/** Cada item de la cola -> su RPC (o Storage + RPC), con el resultado ya clasificado. */
export function crearTransporteSupabase(
  cliente: ClienteTransporte,
): Transporte {
  return async (item, ctx) => {
    switch (item.tipo) {
      case "fichaje":
        return llamarRpc(cliente, item, "registrar_fichaje", {
          p_id: item.id,
          p_objetivo_id: item.payload.objetivoId,
          p_tipo: item.payload.tipo,
          p_lat: item.payload.lat,
          p_lng: item.payload.lng,
          p_precision_m: item.payload.precisionM,
          p_dispositivo_en: item.dispositivoEn,
        });
      case "escaneo":
        return llamarRpc(cliente, item, "registrar_escaneo", {
          p_id: item.id,
          p_qr_token: item.payload.qrToken,
          p_ronda_ejecucion_id: item.payload.rondaEjecucionId,
          p_lat: item.payload.lat,
          p_lng: item.payload.lng,
          p_precision_m: item.payload.precisionM,
          p_dispositivo_en: item.dispositivoEn,
          // Reloj del dispositivo AL ENVIAR: el desfasaje (R4.7) se mide contra el.
          p_enviado_en: ctx.enviadoEn,
          p_origen_ubicacion: item.payload.origenUbicacion ?? "actual",
          p_ubicacion_en: item.payload.ubicacionEn ?? null,
        });
      case "novedad":
        return llamarRpc(cliente, item, "registrar_novedad", {
          p_id: item.id,
          p_objetivo_id: item.payload.objetivoId,
          p_tipo_novedad_id: item.payload.tipoId,
          p_texto: item.payload.texto,
          p_adjuntos_declarados: item.payload.adjuntosDeclarados,
          p_dispositivo_en: item.dispositivoEn,
          p_lat: item.payload.lat,
          p_lng: item.payload.lng,
          p_precision_m: item.payload.precisionM,
        });
      case "adjunto":
        return enviarAdjunto(
          cliente,
          item,
          await ctx.almacen.leerBlob(item.id),
        );
    }
  };
}
