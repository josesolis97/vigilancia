"use client";

import { Clock, Loader2, LocateFixed, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  crearUbicacionConGate,
  type UbicacionConGate,
  type UltimaPosicionPort,
} from "@/features/fichaje/application/ubicacion-port";
import { crearUbicacionNavegador } from "@/features/fichaje/infrastructure/ubicacion-navegador";
import { ultimaPosicionLocal } from "@/features/fichaje/infrastructure/ultima-posicion-local";
import { Button } from "@/shared/ui/button";

import {
  ESPERA_GPS_ESCANEO_MS,
  leerPosicionParaEscaneo,
  type DatosEscaneo,
  type ResultadoEscaneo,
} from "../application/escanear";
import { ResultadoEscaneoVista } from "./resultado-escaneo";

type Fase =
  | { fase: "leyendo" }
  | { fase: "enviando" }
  | {
      fase: "resultado";
      resultado: Extract<ResultadoEscaneo, { ok: true }>;
      precisionM: number | null;
    }
  | { fase: "encolado"; puntoNombre: string | null }
  | { fase: "error"; mensaje: string; reintentable: boolean };

const clave = (token: string) => `escaneo-q:${token}`;

/** UUID por token y pestana: recargar la pagina no duplica el escaneo (R6.4). */
function uuidDe(token: string, nuevo: boolean): string {
  const previo = nuevo ? null : sessionStorage.getItem(clave(token));
  if (previo) return previo;
  const id = crypto.randomUUID();
  sessionStorage.setItem(clave(token), id);
  return id;
}

export function EscaneoDirecto({
  token,
  enviar,
  precisionMaxM,
  ubicacion,
  ultima = ultimaPosicionLocal,
  onIr,
}: {
  token: string;
  enviar: (datos: DatosEscaneo) => Promise<ResultadoEscaneo>;
  precisionMaxM: number;
  ubicacion?: UbicacionConGate;
  ultima?: UltimaPosicionPort;
  onIr?: (ruta: string) => void;
}) {
  const router = useRouter();
  const ir = onIr ?? ((ruta: string) => router.push(ruta));
  const gate = useMemo(
    () =>
      ubicacion ??
      crearUbicacionConGate(
        crearUbicacionNavegador(undefined, {
          esperaMs: ESPERA_GPS_ESCANEO_MS,
        }),
        () => true,
      ),
    [ubicacion],
  );
  const [fase, setFase] = useState<Fase>({ fase: "leyendo" });
  const arrancado = useRef(false);

  async function registrar(nuevoIntento: boolean) {
    setFase({ fase: "leyendo" });
    const lectura = await leerPosicionParaEscaneo(gate, {
      precisionMaxM,
      ultima,
    });
    if (lectura.estado === "sin_turno") {
      return setFase({
        fase: "error",
        mensaje: "Necesitás un turno abierto para escanear. Fichá tu ingreso.",
        reintentable: false,
      });
    }
    setFase({ fase: "enviando" });
    const r = await enviar({
      id: uuidDe(token, nuevoIntento),
      qrToken: token,
      rondaEjecucionId: null,
      ...lectura.ubicacion,
      dispositivoEn: new Date().toISOString(),
    });
    if (!r.ok && r.motivo === "encolado") {
      return setFase({ fase: "encolado", puntoNombre: r.puntoNombre });
    }
    if (!r.ok) {
      return setFase({
        fase: "error",
        mensaje:
          r.motivo === "no_autorizado"
            ? "No tenés autorización para escanear este punto."
            : "No se pudo registrar el escaneo. Revisá la conexión y reintentá.",
        reintentable: r.motivo === "error",
      });
    }
    setFase({
      fase: "resultado",
      resultado: r,
      precisionM: lectura.ubicacion.precisionM,
    });
  }

  useEffect(() => {
    if (arrancado.current) return;
    arrancado.current = true;
    // Efecto de montaje: dispara la lectura puntual + envio una sola vez.
    void registrar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-1 flex-col gap-5">
      <h1 className="sr-only">Escaneo de punto de control</h1>
      {fase.fase === "leyendo" && (
        <div
          role="status"
          className="bg-info-suave text-info flex items-center gap-3 rounded-xl border p-4 text-base font-medium"
        >
          <LocateFixed className="size-6 animate-pulse" aria-hidden="true" />
          Obteniendo ubicación…
        </div>
      )}
      {fase.fase === "enviando" && (
        <div
          role="status"
          className="bg-info-suave text-info flex items-center gap-3 rounded-xl border p-4 text-base font-medium"
        >
          <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          Registrando escaneo…
        </div>
      )}
      {fase.fase === "error" && (
        <div className="space-y-3">
          <p
            role="alert"
            className="border-peligro/50 bg-peligro-suave text-peligro flex items-start gap-3 rounded-xl border-2 p-4 text-base font-medium"
          >
            <TriangleAlert className="size-6 shrink-0" aria-hidden="true" />
            {fase.mensaje}
          </p>
          <div className="grid gap-2">
            {fase.reintentable && (
              <Button
                type="button"
                size="touch"
                onClick={() => registrar(false)}
              >
                Reintentar
              </Button>
            )}
            <Button
              type="button"
              size="touch"
              variant="outline"
              onClick={() => ir("/guardia")}
            >
              Ir a mis rondas
            </Button>
          </div>
        </div>
      )}
      {fase.fase === "encolado" && (
        <section
          aria-label="Escaneo guardado"
          className="border-info/50 bg-info-suave space-y-4 rounded-2xl border-2 p-5"
        >
          <div className="flex items-start gap-3">
            <Clock className="text-info size-10 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <h2 className="text-info text-2xl leading-tight font-bold">
                Escaneo guardado
              </h2>
              {fase.puntoNombre && (
                <p className="text-lg font-semibold">{fase.puntoNombre}</p>
              )}
              <p className="text-base">
                Quedó en el dispositivo y se enviará cuando haya conexión. El
                servidor lo valida al sincronizar.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="touch"
            className="w-full"
            onClick={() => ir("/guardia")}
          >
            Ir a mis rondas
          </Button>
        </section>
      )}
      {fase.fase === "resultado" && (
        <ResultadoEscaneoVista
          resultado={fase.resultado}
          precisionM={fase.precisionM}
          precisionMaxM={precisionMaxM}
          onSiguiente={() => ir("/guardia")}
          onReintentar={() => registrar(true)}
        />
      )}
    </div>
  );
}
