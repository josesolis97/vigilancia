export type ClienteSubida = {
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        cuerpo: Blob,
        opciones: { contentType: string; upsert: boolean },
      ): Promise<{ error: { message: string; statusCode?: string } | null }>;
    };
  };
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ error: { message: string; code?: string } | null }>;
};

export type DatosAdjunto = {
  empresaId: string;
  novedadId: string;
  /** UUID del cliente: clave de idempotencia del adjunto. */
  adjuntoId: string;
  foto: Blob;
};

/** `reintentable`: red/5xx, se puede volver a intentar. `rechazada`: el servidor dijo que no. */
export type ResultadoSubida =
  { ok: true } | { ok: false; motivo: "reintentable" | "rechazada" };

export type SubidorAdjuntos = {
  subir(datos: DatosAdjunto): Promise<ResultadoSubida>;
};

const REINTENTABLE = { ok: false, motivo: "reintentable" } as const;
const RECHAZADA = { ok: false, motivo: "rechazada" } as const;

/**
 * Sube la foto directo a Storage (sin pasar por el servidor de Next, que limita el cuerpo)
 * y la asocia con registrar_adjunto. Cada paso es idempotente: reintentar es seguro.
 */
export function crearSubidor(cliente: ClienteSubida): SubidorAdjuntos {
  return {
    async subir({ empresaId, novedadId, adjuntoId, foto }) {
      const ruta = `${empresaId}/${novedadId}/${adjuntoId}.jpg`;
      try {
        const { error } = await cliente.storage
          .from("novedades")
          .upload(ruta, foto, { contentType: "image/jpeg", upsert: false });
        // 409 = el objeto ya esta (reintento tras un corte): se sigue con el registro.
        if (error && error.statusCode !== "409") {
          const codigo = Number(error.statusCode);
          return codigo >= 400 && codigo < 500 ? RECHAZADA : REINTENTABLE;
        }
        const { error: errorRpc } = await cliente.rpc("registrar_adjunto", {
          p_id: adjuntoId,
          p_novedad_id: novedadId,
          p_storage_path: ruta,
        });
        if (!errorRpc) return { ok: true };
        // Sin codigo (red) o error de PostgREST (JWT vencido, etc.): reintentable.
        const reintentable =
          !errorRpc.code || errorRpc.code.startsWith("PGRST");
        return reintentable ? REINTENTABLE : RECHAZADA;
      } catch {
        return REINTENTABLE;
      }
    },
  };
}
