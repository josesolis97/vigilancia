"use client";

import { useMemo, useState, type ReactNode } from "react";

import {
  leerPosicionParaFichaje,
  type DatosFichaje,
  type MotivoEnvio,
  type ResultadoEnvio,
} from "../application/fichar";
import {
  crearUbicacionConGate,
  type CodigoUbicacion,
  type Posicion,
  type UbicacionConGate,
  type UltimaPosicionPort,
} from "../application/ubicacion-port";
import type { TipoFichaje } from "../domain/turno";
import { crearUbicacionNavegador } from "../infrastructure/ubicacion-navegador";
import { ultimaPosicionLocal } from "../infrastructure/ultima-posicion-local";
import { PanelFichaje, type FasePanel } from "./panel-fichaje";

const MSG_UBICACION: Record<CodigoUbicacion, string> = {
  permiso_denegado:
    "Sin permiso de ubicación: habilitalo en el navegador. No se registró el fichaje.",
  no_disponible: "No se pudo obtener la ubicación. No se registró el fichaje.",
  timeout: "La ubicación tardó demasiado. No se registró el fichaje.",
};

const MSG_ENVIO: Record<MotivoEnvio, string> = {
  turno_ya_abierto: "Ya tenés un turno abierto.",
  sin_turno_abierto: "No tenés un turno abierto para cerrar.",
  objetivo_distinto: "El turno abierto es de otro objetivo.",
  no_autorizado: "No estás asignado a ese objetivo.",
  error: "No se pudo registrar el fichaje. Reintentá.",
};

type Turno = { objetivoId: string; desde: string };

type Props = {
  objetivos: { id: string; nombre: string }[];
  turnoInicial: Turno | null;
  precisionMaxM: number;
  enviar: (datos: DatosFichaje) => Promise<ResultadoEnvio>;
  /** Inyectable para tests; por defecto, geolocalizacion del navegador. */
  ubicacion?: UbicacionConGate;
  /** Inyectable para tests; por defecto, localStorage. */
  ultima?: UltimaPosicionPort;
  /**
   * Rondas de hoy del objetivo del turno; solo se muestran con turno abierto. Puede ser una
   * funcion del turno actual (que cambia al fichar, tambien sin conexion).
   */
  rondas?: ReactNode | ((turno: Turno) => ReactNode);
  /** Acceso a novedades; solo se muestra con turno abierto. */
  novedades?: ReactNode | ((turno: Turno) => ReactNode);
};

function resolver(
  v: ReactNode | ((turno: Turno) => ReactNode),
  turno: Turno,
): ReactNode {
  return typeof v === "function" ? v(turno) : v;
}

export function FichajeContainer(props: Props) {
  const [turno, setTurno] = useState(props.turnoInicial);
  const [objetivoId, setObjetivoId] = useState(
    props.turnoInicial?.objetivoId ?? props.objetivos[0]?.id ?? "",
  );
  const [estado, setEstado] = useState<FasePanel>({ fase: "reposo" });
  const ubicacion = useMemo(
    () =>
      props.ubicacion ??
      crearUbicacionConGate(crearUbicacionNavegador(), () => turno !== null),
    [props.ubicacion, turno],
  );

  async function enviarPosicion(tipo: TipoFichaje, pos: Posicion) {
    setEstado({ fase: "enviando" });
    const r = await props.enviar({
      id: crypto.randomUUID(),
      objetivoId,
      tipo,
      lat: pos.lat,
      lng: pos.lng,
      precisionM: pos.precisionM,
      dispositivoEn: new Date().toISOString(),
    });
    if (!r.ok)
      return setEstado({ fase: "error", mensaje: MSG_ENVIO[r.motivo] });
    setTurno(
      tipo === "ingreso"
        ? { objetivoId, desde: new Date().toISOString() }
        : null,
    );
    const nombre = tipo === "ingreso" ? "Ingreso" : "Egreso";
    setEstado({
      fase: "exito",
      mensaje: r.pendiente
        ? `${nombre} guardado en el dispositivo. Se enviará cuando haya conexión.`
        : `${nombre} registrado.`,
    });
  }

  async function fichar(tipo: TipoFichaje) {
    setEstado({ fase: "leyendo" });
    const lectura = await leerPosicionParaFichaje(
      ubicacion,
      props.precisionMaxM,
      props.ultima ?? ultimaPosicionLocal,
    );
    if (lectura.estado === "error_ubicacion") {
      return setEstado({
        fase: "error",
        mensaje: MSG_UBICACION[lectura.codigo],
      });
    }
    if (lectura.estado === "precision_baja") {
      setPendiente(lectura.posicion);
      return setEstado({
        fase: "precision_baja",
        precisionM: lectura.posicion.precisionM,
        tipo,
      });
    }
    await enviarPosicion(tipo, lectura.posicion);
  }

  const [pendiente, setPendiente] = useState<Posicion | null>(null);

  return (
    <PanelFichaje
      objetivos={props.objetivos}
      objetivoId={objetivoId}
      enTurno={turno}
      estado={estado}
      precisionMaxM={props.precisionMaxM}
      onObjetivo={setObjetivoId}
      onFichar={fichar}
      onReintentar={fichar}
      onFicharIgual={(tipo) => pendiente && enviarPosicion(tipo, pendiente)}
      rondas={turno ? resolver(props.rondas, turno) : null}
      novedades={turno ? resolver(props.novedades, turno) : null}
    />
  );
}
