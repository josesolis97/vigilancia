"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { crearClienteNavegador } from "@/shared/supabase/navegador";

import {
  iniciarEnVivo,
  suscribirCambiosPanel,
  type ClienteRealtime,
  type EstadoEnVivo,
  type Suscripcion,
} from "../application/en-vivo";
import type { DatosPanel } from "../domain/panel";
import type { OpcionObjetivo } from "./filtro-objetivo";
import { IndicadorEnVivo } from "./indicador-en-vivo";
import { PanelOperativo } from "./panel-operativo";

/**
 * Contenedor del dashboard (R7.2): guarda los datos, se mantiene al dia con Realtime y un
 * sondeo de respaldo de 30 s, y lleva el filtro por objetivo a la URL. La presentacion vive
 * en PanelOperativo.
 */
export function PanelEnVivo({
  inicial,
  generadoEn,
  objetivoId,
  objetivos,
  tz,
  cargar,
  suscribir,
}: {
  inicial: DatosPanel;
  /** ISO del servidor al armar `inicial`. */
  generadoEn: string;
  objetivoId: string | null;
  objetivos: readonly OpcionObjetivo[];
  tz: string;
  /** Vuelve a leer el panel (server action, con la sesion del usuario). */
  cargar: (objetivoId: string | null) => Promise<DatosPanel>;
  /** Inyectable para tests; por defecto Supabase Realtime con la sesion del navegador. */
  suscribir?: Suscripcion;
}) {
  const router = useRouter();
  const [datos, setDatos] = useState(inicial);
  const [actualizadoEn, setActualizadoEn] = useState(generadoEn);
  const [estado, setEstado] = useState<EstadoEnVivo>("sondeo");
  const [hayError, setHayError] = useState(false);
  const [actualizando, setActualizando] = useState(false);

  // Siempre la ultima version de `cargar`/filtro sin reiniciar la suscripcion.
  const refrescarRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    refrescarRef.current = async () => {
      setActualizando(true);
      try {
        setDatos(await cargar(objetivoId));
        setActualizadoEn(new Date().toISOString());
        setHayError(false);
      } catch {
        setHayError(true);
      } finally {
        setActualizando(false);
      }
    };
  });

  useEffect(() => {
    const detener = iniciarEnVivo({
      refrescar: () => refrescarRef.current(),
      suscribir:
        suscribir ??
        suscribirCambiosPanel(
          crearClienteNavegador() as unknown as ClienteRealtime,
        ),
      alEstado: setEstado,
    });
    return detener;
  }, [suscribir]);

  return (
    <PanelOperativo
      datos={datos}
      objetivos={objetivos}
      objetivoId={objetivoId}
      tz={tz}
      alFiltrar={(id) =>
        router.replace(id ? `/panel?objetivo=${id}` : "/panel")
      }
      estadoVivo={
        <IndicadorEnVivo
          estado={estado}
          actualizadoEn={actualizadoEn}
          tz={tz}
          hayError={hayError}
          actualizando={actualizando}
          alActualizar={() => void refrescarRef.current()}
        />
      }
    />
  );
}
