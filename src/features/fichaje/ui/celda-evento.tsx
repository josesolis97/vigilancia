"use client";

import { History } from "lucide-react";
import { useState } from "react";

import { formatearFechaHoraCompleta } from "@/shared/tiempo/formato";
import { Button } from "@/shared/ui/button";
import { StatusBadge } from "@/shared/ui/status-badge";

import type { EventoTurno } from "../domain/panel";
import { CadenaCorreccion } from "./cadena-correccion";
import { DialogoCorreccionFichaje } from "./dialogo-correccion-fichaje";

/** Un ingreso o egreso del turno: hora local, distancia y precision (nunca coordenadas). */
export function CeldaEvento({
  evento,
  guardia,
  tz,
}: {
  evento: EventoTurno;
  guardia: string;
  tz: string;
}) {
  const [historial, setHistorial] = useState(false);
  return (
    <div className="space-y-1.5">
      <p className="font-medium tabular-nums">
        {formatearFechaHoraCompleta(evento.instante, tz)}
      </p>
      {evento.corregido && (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tono="info">Corregido</StatusBadge>
          {evento.original && (
            <span className="text-muted-foreground text-xs tabular-nums line-through">
              Original:{" "}
              {formatearFechaHoraCompleta(evento.original.instante, tz)}
            </span>
          )}
        </div>
      )}
      <p className="text-muted-foreground text-xs">
        {evento.distanciaM !== null ? (
          <span>a {evento.distanciaM} m del objetivo</span>
        ) : (
          <span>Sin referencia de ubicación</span>
        )}
        {" · "}
        <span>Precisión ±{Math.round(evento.precisionM)} m</span>
      </p>
      {(evento.fueraDeZona || evento.precisionBaja) && (
        <div className="flex flex-wrap gap-1">
          {evento.fueraDeZona && (
            <StatusBadge tono="alerta">Fuera de zona</StatusBadge>
          )}
          {evento.precisionBaja && (
            <StatusBadge tono="alerta">Precisión baja</StatusBadge>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <DialogoCorreccionFichaje evento={evento} guardia={guardia} tz={tz} />
        {evento.corregido && evento.versiones.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-expanded={historial}
            onClick={() => setHistorial((h) => !h)}
          >
            <History /> {historial ? "Ocultar historial" : "Ver historial"}
          </Button>
        )}
      </div>
      {historial && <CadenaCorreccion versiones={evento.versiones} tz={tz} />}
    </div>
  );
}
