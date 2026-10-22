import type { ReactNode } from "react";
import {
  CircleCheck,
  CircleOff,
  LocateFixed,
  Loader2,
  LogIn,
  LogOut,
  MapPinOff,
  TriangleAlert,
} from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { formatearHora } from "@/shared/tiempo/formato";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

import type { TipoFichaje } from "../domain/turno";
import { RelojActual } from "./reloj-actual";

export type FasePanel =
  | { fase: "reposo" }
  | { fase: "leyendo" }
  | { fase: "enviando" }
  | { fase: "precision_baja"; precisionM: number; tipo: TipoFichaje }
  | { fase: "error"; mensaje: string }
  | { fase: "exito"; mensaje: string };

type Props = {
  objetivos: { id: string; nombre: string }[];
  objetivoId: string;
  enTurno: { desde: string } | null;
  estado: FasePanel;
  precisionMaxM: number;
  onObjetivo: (id: string) => void;
  onFichar: (tipo: TipoFichaje) => void;
  onReintentar: (tipo: TipoFichaje) => void;
  onFicharIgual: (tipo: TipoFichaje) => void;
  rondas?: ReactNode;
  novedades?: ReactNode;
};

export function PanelFichaje(p: Props) {
  if (p.objetivos.length === 0) {
    return (
      <EmptyState
        icono={MapPinOff}
        titulo="No tenés objetivos asignados"
        descripcion="Pedile a tu supervisor que te asigne un objetivo para poder fichar."
        className="my-auto"
      />
    );
  }
  const ocupado = p.estado.fase === "leyendo" || p.estado.fase === "enviando";
  const tipo: TipoFichaje = p.enTurno ? "egreso" : "ingreso";
  const nombreObjetivo =
    p.objetivos.find((o) => o.id === p.objetivoId)?.nombre ?? "";

  return (
    <div className="flex flex-1 flex-col gap-5">
      <h1 className="sr-only">Fichaje</h1>

      <section
        aria-label="Estado del turno"
        className={cn(
          "rounded-2xl border-2 p-5",
          p.enTurno
            ? "border-exito/50 bg-exito-suave"
            : "border-border bg-card",
        )}
      >
        <div className="space-y-3">
          <div>
            <p
              className={cn(
                "flex items-center gap-2 text-3xl leading-none font-bold tracking-tight",
                p.enTurno ? "text-exito" : "text-foreground",
              )}
            >
              {p.enTurno ? (
                <CircleCheck className="size-8" aria-hidden="true" />
              ) : (
                <CircleOff className="size-8" aria-hidden="true" />
              )}
              {p.enTurno ? "En turno" : "Fuera de turno"}
            </p>
          </div>
          <div className="flex items-end justify-between gap-3">
            <p className="text-muted-foreground text-base">
              {p.enTurno
                ? `Desde las ${formatearHora(p.enTurno.desde)} hs`
                : "Elegí tu objetivo y fichá el ingreso."}
            </p>
            <RelojActual className="text-4xl leading-none font-semibold tabular-nums" />
          </div>
        </div>
        {p.enTurno && (
          <p className="mt-4 border-t pt-3 text-lg font-semibold">
            {nombreObjetivo}
          </p>
        )}
      </section>

      <div className="space-y-2">
        <Label htmlFor="objetivo" className="text-base">
          Objetivo
        </Label>
        <SelectNativo
          id="objetivo"
          tactil
          value={p.objetivoId}
          disabled={ocupado || p.enTurno !== null}
          onChange={(e) => p.onObjetivo(e.target.value)}
        >
          {p.objetivos.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </SelectNativo>
      </div>

      {p.rondas}

      {p.novedades}

      {p.estado.fase === "leyendo" && (
        <div
          role="status"
          className="bg-info-suave text-info flex items-center gap-3 rounded-xl border p-4 text-base font-medium"
        >
          <LocateFixed className="size-6 animate-pulse" aria-hidden="true" />
          Obteniendo ubicación…
        </div>
      )}
      {p.estado.fase === "enviando" && (
        <div
          role="status"
          className="bg-info-suave text-info flex items-center gap-3 rounded-xl border p-4 text-base font-medium"
        >
          <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          Registrando fichaje…
        </div>
      )}
      {p.estado.fase === "precision_baja" && (
        <div
          role="alert"
          className="border-advertencia/50 bg-advertencia-suave text-foreground space-y-4 rounded-xl border-2 p-4"
        >
          <div className="flex items-start gap-3">
            <TriangleAlert
              className="text-advertencia size-7 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-lg font-bold">Ubicación poco precisa</p>
              <p className="text-base">
                Precisión actual:{" "}
                <strong className="tabular-nums">
                  {Math.round(p.estado.precisionM)} m
                </strong>{" "}
                (máximo {p.precisionMaxM} m). Probá moverte a un lugar abierto y
                reintentar.
              </p>
            </div>
          </div>
          <div className="grid gap-2">
            <Button
              type="button"
              size="touch"
              onClick={() => p.onReintentar(tipo)}
            >
              Reintentar
            </Button>
            <Button
              type="button"
              size="touch"
              variant="outline"
              onClick={() => p.onFicharIgual(tipo)}
            >
              Fichar igual
            </Button>
            <p className="text-muted-foreground text-center text-xs">
              Si fichás igual, el registro queda marcado como baja precisión.
            </p>
          </div>
        </div>
      )}
      {p.estado.fase === "error" && (
        <p
          role="alert"
          className="border-peligro/50 bg-peligro-suave text-peligro flex items-start gap-3 rounded-xl border-2 p-4 text-base font-medium"
        >
          <TriangleAlert className="size-6 shrink-0" aria-hidden="true" />
          {p.estado.mensaje}
        </p>
      )}
      {p.estado.fase === "exito" && (
        <p
          role="status"
          className="border-exito/50 bg-exito-suave text-exito flex items-center gap-3 rounded-xl border-2 p-4 text-base font-semibold"
        >
          <CircleCheck className="size-6 shrink-0" aria-hidden="true" />
          {p.estado.mensaje}
        </p>
      )}

      <div className="bg-background/95 sticky bottom-0 -mx-4 mt-auto border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <Button
          type="button"
          size="xl"
          disabled={ocupado}
          onClick={() => p.onFichar(tipo)}
          className={cn(
            tipo === "egreso" &&
              "bg-acento text-acento-foreground hover:bg-acento/90",
          )}
        >
          {tipo === "ingreso" ? <LogIn /> : <LogOut />}
          {tipo === "ingreso" ? "Fichar ingreso" : "Fichar egreso"}
        </Button>
      </div>
    </div>
  );
}
