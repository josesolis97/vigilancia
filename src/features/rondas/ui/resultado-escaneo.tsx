import { CircleCheck, CircleX, ScanLine, TriangleAlert } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

import type { ResultadoEscaneo } from "../application/escanear";
import { textoMotivo, tituloResultado } from "../domain/motivos";

type Props = {
  resultado: Extract<ResultadoEscaneo, { ok: true }>;
  /** Datos de la lectura, para explicar la precision. */
  precisionM?: number | null;
  precisionMaxM?: number;
  onSiguiente: () => void;
  onReintentar: () => void;
};

export function ResultadoEscaneoVista({
  resultado: r,
  precisionM,
  precisionMaxM,
  onSiguiente,
  onReintentar,
}: Props) {
  return (
    <section
      aria-label="Resultado del escaneo"
      className={cn(
        "space-y-4 rounded-2xl border-2 p-5",
        r.valido
          ? "border-exito/50 bg-exito-suave"
          : "border-peligro/50 bg-peligro-suave",
      )}
    >
      <div className="flex items-start gap-3">
        {r.valido ? (
          <CircleCheck
            className="text-exito size-10 shrink-0"
            aria-hidden="true"
          />
        ) : (
          <CircleX
            className="text-peligro size-10 shrink-0"
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 space-y-1">
          <h2
            className={cn(
              "text-2xl leading-tight font-bold",
              r.valido ? "text-exito" : "text-peligro",
            )}
          >
            {tituloResultado(r.valido)}
          </h2>
          {r.puntoNombre && (
            <p className="text-lg font-semibold">{r.puntoNombre}</p>
          )}
          {/* En un punto interior un escaneo valido puede venir con una ubicacion lejana:
              no se muestra, solo confundiria. */}
          {r.distanciaM !== null &&
            (!r.valido || r.radioM === null || r.distanciaM <= r.radioM) && (
              <p className="text-muted-foreground text-base tabular-nums">
                Distancia al punto: {Math.round(r.distanciaM)} m
              </p>
            )}
        </div>
      </div>

      {!r.valido && (
        <div role="alert" className="space-y-3">
          <ul className="space-y-2">
            {r.motivos.map((m) => (
              <li
                key={m}
                className="flex items-start gap-2 text-base font-medium"
              >
                <TriangleAlert
                  className="text-peligro mt-0.5 size-5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {textoMotivo(m, {
                    distanciaM: r.distanciaM,
                    radioM: r.radioM,
                    precisionM,
                    precisionMaxM,
                  })}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-sm">
            El intento queda registrado pero no cuenta para completar la ronda.
          </p>
        </div>
      )}

      {r.relojSospechoso && (
        <p className="border-advertencia/50 bg-advertencia-suave flex items-start gap-2 rounded-lg border p-3 text-sm">
          <TriangleAlert
            className="text-advertencia mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          La hora del reloj del teléfono difiere de la del servidor. Revisá la
          fecha y hora de tu dispositivo.
        </p>
      )}

      <div className="grid gap-2">
        <Button type="button" size="xl" onClick={onSiguiente}>
          <ScanLine />
          Escanear otro punto
        </Button>
        {!r.valido && (
          <Button
            type="button"
            size="touch"
            variant="outline"
            onClick={onReintentar}
          >
            Reintentar
          </Button>
        )}
      </div>
    </section>
  );
}
