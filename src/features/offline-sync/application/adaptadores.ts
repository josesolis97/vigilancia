import {
  type DatosFichaje,
  type MotivoEnvio,
  type ResultadoEnvio,
} from "@/features/fichaje/application/fichar";
import type { Posicion } from "@/features/fichaje/application/ubicacion-port";
import {
  MSG_NOVEDAD,
  type MotivoNovedad,
} from "@/features/novedades/application/registrar";
import {
  resultadoDeFila,
  type DatosEscaneo,
  type FilaEscaneo,
  type ResultadoEscaneo,
} from "@/features/rondas/application/escanear";

import { buscarPuntoPorToken, type PuntoOffline } from "./cache-offline";
import type { ColaCliente } from "./cola-cliente";

/**
 * Adaptadores entre la cola offline y las pantallas: cada `enviar` encola (persiste en
 * IndexedDB), intenta enviar si hay red y devuelve el mismo tipo de resultado que antes.
 */

const MOTIVOS_FICHAJE: MotivoEnvio[] = [
  "turno_ya_abierto",
  "sin_turno_abierto",
  "objetivo_distinto",
  "no_autorizado",
];

export function crearEnviarFichaje(
  cola: Pick<ColaCliente, "encolarFichaje" | "enviarYEsperar">,
) {
  return async (d: DatosFichaje): Promise<ResultadoEnvio> => {
    const item = await cola.encolarFichaje({
      id: d.id,
      objetivoId: d.objetivoId,
      tipo: d.tipo,
      lat: d.lat,
      lng: d.lng,
      precisionM: d.precisionM,
      dispositivoEn: d.dispositivoEn,
    });
    const r = await cola.enviarYEsperar(item.id);
    if (r.tipo === "confirmado") return { ok: true };
    if (r.tipo === "pendiente") return { ok: true, pendiente: true };
    const motivo = MOTIVOS_FICHAJE.find((m) => m === r.motivo);
    return { ok: false, motivo: motivo ?? "error" };
  };
}

export function crearEnviarEscaneo(
  cola: Pick<ColaCliente, "encolarEscaneo" | "enviarYEsperar">,
  puntos: PuntoOffline[],
) {
  return async (d: DatosEscaneo): Promise<ResultadoEscaneo> => {
    const item = await cola.encolarEscaneo({
      id: d.id,
      qrToken: d.qrToken,
      rondaEjecucionId: d.rondaEjecucionId,
      lat: d.lat,
      lng: d.lng,
      precisionM: d.precisionM,
      origenUbicacion: d.origenUbicacion,
      ubicacionEn: d.ubicacionEn,
      dispositivoEn: d.dispositivoEn,
    });
    const r = await cola.enviarYEsperar(item.id);
    if (r.tipo === "confirmado") {
      const fila = r.resultado as FilaEscaneo & {
        punto_control_id: string | null;
      };
      const punto = puntos.find((p) => p.id === fila.punto_control_id);
      return resultadoDeFila(
        fila,
        punto ? { nombre: punto.nombre, radioM: punto.radioM } : null,
      );
    }
    if (r.tipo === "pendiente") {
      const punto = buscarPuntoPorToken(puntos, d.qrToken);
      return {
        ok: false,
        motivo: "encolado",
        puntoControlId: punto?.id ?? null,
        puntoNombre: punto?.nombre ?? null,
      };
    }
    return {
      ok: false,
      motivo:
        r.motivo === "no_autorizado" || r.motivo === "ubicacion_requerida"
          ? r.motivo
          : "error",
    };
  };
}

export type DatosNovedadForm = {
  id: string;
  objetivoId: string;
  tipoId: string;
  texto: string;
  posicion: Posicion | null;
  fotos: Blob[];
};

export type ResultadoNovedadCola =
  | {
      ok: true;
      /** registrada = el servidor ya la tiene; guardada = en el dispositivo. */
      estado: "registrada" | "guardada";
      fotosPendientes: number;
    }
  | { ok: false; motivo: MotivoNovedad };

export function crearEnviarNovedad(
  cola: Pick<ColaCliente, "encolarNovedad" | "enviarYEsperar" | "estado">,
  empresaId: string,
) {
  return async (d: DatosNovedadForm): Promise<ResultadoNovedadCola> => {
    const { novedad } = await cola.encolarNovedad(
      {
        id: d.id,
        objetivoId: d.objetivoId,
        tipoId: d.tipoId,
        texto: d.texto,
        posicion: d.posicion,
        empresaId,
      },
      d.fotos,
    );
    const r = await cola.enviarYEsperar(novedad.id);
    if (r.tipo === "pendiente") {
      return { ok: true, estado: "guardada", fotosPendientes: d.fotos.length };
    }
    if (r.tipo === "rechazado") {
      const motivo = (Object.keys(MSG_NOVEDAD) as MotivoNovedad[]).find(
        (m) => m === r.motivo,
      );
      return { ok: false, motivo: motivo ?? "error" };
    }
    const fotosPendientes = cola
      .estado()
      .items.filter(
        (i) => i.tipo === "adjunto" && i.payload.novedadId === novedad.id,
      ).length;
    return { ok: true, estado: "registrada", fotosPendientes };
  };
}
