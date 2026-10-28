"use client";

import { ArrowDown, ArrowUp, Loader2, Plus, Save, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { SelectNativo } from "@/shared/ui/select-nativo";

import type { ResultadoPuntos } from "../application/acciones";
import { moverElemento } from "../domain/plan";

type PuntoItem = { id: string; nombre: string };

type Props = {
  seleccionados: PuntoItem[];
  disponibles: PuntoItem[];
  /** Server action `guardarPuntosPlan` ya enlazada al plan. */
  guardar: (puntoIds: string[]) => Promise<ResultadoPuntos>;
};

const mismos = (a: PuntoItem[], b: PuntoItem[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id);

/** Lista ordenada de puntos del plan: la posicion es el orden de la ronda. */
export function EditorPuntos({ seleccionados, disponibles, guardar }: Props) {
  const [guardados, setGuardados] = useState(seleccionados);
  const [lista, setLista] = useState(seleccionados);
  const [libres, setLibres] = useState(disponibles);
  const [elegido, setElegido] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const sinCambios = mismos(lista, guardados);
  const idElegido = libres.some((p) => p.id === elegido)
    ? elegido
    : (libres[0]?.id ?? "");

  function agregar() {
    const punto = libres.find((p) => p.id === idElegido);
    if (!punto) return;
    setLista([...lista, punto]);
    setLibres(libres.filter((p) => p.id !== punto.id));
  }

  function quitar(punto: PuntoItem) {
    setLista(lista.filter((p) => p.id !== punto.id));
    setLibres([...libres, punto]);
  }

  function guardarCambios() {
    setError(null);
    iniciar(async () => {
      const r = await guardar(lista.map((p) => p.id));
      if (r.ok) {
        setGuardados(lista);
        toast.success("Puntos de la ronda guardados.");
      } else {
        setError(r.mensaje);
        toast.error(r.mensaje);
      }
    });
  }

  return (
    <div className="space-y-4">
      {lista.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-6 text-center text-sm">
          Todavía no hay puntos en la ronda. Agregá al menos uno para que se
          generen ejecuciones.
        </p>
      ) : (
        <ol className="divide-y rounded-lg border">
          {lista.map((p, i) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <span className="bg-muted text-muted-foreground grid size-6 shrink-0 place-items-center rounded-full font-mono text-xs">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {p.nombre}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Subir ${p.nombre}`}
                disabled={i === 0 || pendiente}
                onClick={() => setLista(moverElemento(lista, i, -1))}
              >
                <ArrowUp className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Bajar ${p.nombre}`}
                disabled={i === lista.length - 1 || pendiente}
                onClick={() => setLista(moverElemento(lista, i, 1))}
              >
                <ArrowDown className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Quitar ${p.nombre}`}
                disabled={pendiente}
                onClick={() => quitar(p)}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ol>
      )}

      {libres.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <SelectNativo
            aria-label="Punto a agregar"
            className="sm:max-w-xs"
            value={idElegido}
            onChange={(e) => setElegido(e.target.value)}
          >
            {libres.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </SelectNativo>
          <Button type="button" variant="outline" onClick={agregar}>
            <Plus className="size-4" />
            Agregar
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-peligro text-sm font-medium">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <Button
          type="button"
          disabled={sinCambios || pendiente}
          onClick={guardarCambios}
        >
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          Guardar puntos
        </Button>
      </div>
    </div>
  );
}
