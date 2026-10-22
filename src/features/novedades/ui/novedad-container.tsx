"use client";

import { useMemo } from "react";

import { crearUbicacionConGate } from "@/features/fichaje/application/ubicacion-port";
import { crearUbicacionNavegador } from "@/features/fichaje/infrastructure/ubicacion-navegador";
import { crearClienteNavegador } from "@/shared/supabase/navegador";

import { registrarNovedad } from "../application/acciones";
import type { TipoElegible } from "../application/consultas";
import {
  crearSubidor,
  type ClienteSubida,
} from "../infrastructure/subidor-adjuntos";
import { FormularioNovedad } from "./formulario-novedad";

type Props = {
  objetivoId: string;
  objetivoNombre: string;
  tipos: TipoElegible[];
};

/**
 * Cableado real del formulario. La pagina solo lo monta con turno abierto (verificado en el
 * servidor), por eso el gate de ubicacion se abre; el servidor igual rechaza sin turno.
 * Las lecturas de GPS son siempre puntuales (getCurrentPosition), nunca seguimiento.
 */
export function NovedadContainer(props: Props) {
  const subidor = useMemo(
    () => crearSubidor(crearClienteNavegador() as unknown as ClienteSubida),
    [],
  );
  const ubicacion = useMemo(
    () => crearUbicacionConGate(crearUbicacionNavegador(), () => true),
    [],
  );
  return (
    <FormularioNovedad
      {...props}
      registrar={registrarNovedad}
      subidor={subidor}
      ubicacion={ubicacion}
    />
  );
}
