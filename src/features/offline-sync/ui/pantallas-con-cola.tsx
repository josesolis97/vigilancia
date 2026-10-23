"use client";

import { useMemo, type ReactNode } from "react";

import { crearUbicacionNavegador } from "@/features/fichaje/infrastructure/ubicacion-navegador";
import { FichajeContainer } from "@/features/fichaje/ui/fichaje-container";
import type { TurnoActual } from "@/features/fichaje/application/consultas";
import { FormularioNovedad } from "@/features/novedades/ui/formulario-novedad";
import type { TipoElegible } from "@/features/novedades/application/consultas";
import type { RondaGuardia } from "@/features/rondas/application/consultas-guardia";
import { EscaneoDirecto } from "@/features/rondas/ui/escaneo-directo";
import { RondaContainer } from "@/features/rondas/ui/ronda-container";
import { Skeleton } from "@/shared/ui/skeleton";

import {
  crearEnviarEscaneo,
  crearEnviarFichaje,
  crearEnviarNovedad,
} from "../application/adaptadores";
import { buscarPuntoPorToken } from "../application/cache-offline";
import { crearGateOffline } from "../application/gate-offline";
import { turnoLocal } from "../domain/cola";
import { useCola } from "./contexto-cola";

function Cargando() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-36 rounded-2xl" />
      <Skeleton className="h-14" />
      <Skeleton className="h-16 rounded-xl" />
    </div>
  );
}

/** Gate de GPS (R3.5) alimentado por el turno conocido + los fichajes en cola. */
function useGate(turnoBase: TurnoActual | null) {
  const { cola } = useCola();
  return useMemo(
    () =>
      crearGateOffline(crearUbicacionNavegador(), () => ({
        base: turnoBase,
        items: cola?.estado().items ?? [],
      })),
    [cola, turnoBase],
  );
}

type PropsFichaje = {
  objetivos: { id: string; nombre: string }[];
  turnoInicial: TurnoActual | null;
  precisionMaxM: number;
  rondas?: ReactNode | ((turno: TurnoActual) => ReactNode);
  novedades?: ReactNode | ((turno: TurnoActual) => ReactNode);
};

/** Fichaje por la cola: el turno inicial incluye los fichajes que aun no se enviaron. */
export function FichajeConCola(props: PropsFichaje) {
  const { cola, cargada, estado } = useCola();
  // Se calcula una sola vez al cargar la cola: despues manda el estado del container.
  const turno = useMemo(
    () => (cargada ? turnoLocal(props.turnoInicial, estado.items) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cargada, props.turnoInicial],
  );
  if (!cargada || !cola) return <Cargando />;
  return (
    <FichajeContainer
      objetivos={props.objetivos}
      turnoInicial={turno}
      precisionMaxM={props.precisionMaxM}
      enviar={crearEnviarFichaje(cola)}
      rondas={props.rondas}
      novedades={props.novedades}
    />
  );
}

function conEnCola(
  ronda: RondaGuardia,
  items: ReturnType<typeof useCola>["estado"]["items"],
  puntos: NonNullable<ReturnType<typeof useCola>["inicio"]>["puntos"],
): RondaGuardia {
  const pendientes = new Set<string>();
  for (const i of items) {
    if (
      i.tipo === "escaneo" &&
      i.estado !== "error" &&
      i.payload.rondaEjecucionId === ronda.id
    ) {
      const p = buscarPuntoPorToken(puntos, i.payload.qrToken);
      if (p) pendientes.add(p.id);
    }
  }
  return {
    ...ronda,
    puntos: ronda.puntos.map((p) => ({
      ...p,
      enCola: !p.escaneado && pendientes.has(p.id),
    })),
  };
}

type PropsRonda = {
  ronda: RondaGuardia;
  ahora: string;
  tz?: string;
  precisionMaxM: number;
  turnoBase: TurnoActual | null;
};

export function RondaConCola({ turnoBase, ...props }: PropsRonda) {
  const { cola, cargada, estado, inicio } = useCola();
  const gate = useGate(turnoBase);
  const puntos = useMemo(() => inicio?.puntos ?? [], [inicio]);
  const ronda = useMemo(
    () => conEnCola(props.ronda, estado.items, puntos),
    // Solo al cargar: despues el container lleva su propio estado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.ronda, cargada, puntos],
  );
  if (!cargada || !cola) return <Cargando />;
  return (
    <RondaContainer
      {...props}
      ronda={ronda}
      enviar={crearEnviarEscaneo(cola, puntos)}
      ubicacion={gate}
    />
  );
}

export function EscaneoConCola({
  token,
  precisionMaxM,
  turnoBase,
}: {
  token: string;
  precisionMaxM: number;
  turnoBase: TurnoActual | null;
}) {
  const { cola, cargada, inicio } = useCola();
  const gate = useGate(turnoBase);
  if (!cargada || !cola) return <Cargando />;
  return (
    <EscaneoDirecto
      token={token}
      precisionMaxM={precisionMaxM}
      enviar={crearEnviarEscaneo(cola, inicio?.puntos ?? [])}
      ubicacion={gate}
    />
  );
}

export function NovedadConCola(props: {
  objetivoId: string;
  objetivoNombre: string;
  tipos: TipoElegible[];
  turnoBase: TurnoActual | null;
}) {
  const { cola, cargada, sesion } = useCola();
  const gate = useGate(props.turnoBase);
  if (!cargada || !cola) return <Cargando />;
  return (
    <FormularioNovedad
      objetivoId={props.objetivoId}
      objetivoNombre={props.objetivoNombre}
      tipos={props.tipos}
      enviar={crearEnviarNovedad(cola, sesion?.empresaId ?? "")}
      ubicacion={gate}
    />
  );
}
