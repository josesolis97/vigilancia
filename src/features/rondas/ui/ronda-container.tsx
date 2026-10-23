"use client";

import {
  CircleCheck,
  Clock,
  Loader2,
  LocateFixed,
  ScanLine,
  TriangleAlert,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { crearUbicacionConGate } from "@/features/fichaje/application/ubicacion-port";
import type {
  CodigoUbicacion,
  UbicacionConGate,
} from "@/features/fichaje/application/ubicacion-port";
import { crearUbicacionNavegador } from "@/features/fichaje/infrastructure/ubicacion-navegador";
import { formatearHora } from "@/shared/tiempo/formato";
import { Button } from "@/shared/ui/button";
import { StatusBadge } from "@/shared/ui/status-badge";

import type { RondaGuardia } from "../application/consultas-guardia";
import {
  leerPosicionParaEscaneo,
  type DatosEscaneo,
  type ResultadoEscaneo,
} from "../application/escanear";
import { etiquetaEstado } from "../domain/plan";
import { extraerToken } from "../domain/token-qr";
import { EscanerQr, type FabricaEscaner } from "./escaner-qr";
import { PuntosRonda } from "./puntos-ronda";
import { ResultadoEscaneoVista } from "./resultado-escaneo";
import { BarraProgreso, estaAbierta } from "./rondas-guardia";

const MSG_UBICACION: Record<CodigoUbicacion, string> = {
  permiso_denegado:
    "Sin permiso de ubicación: habilitalo en el navegador. No se registró el escaneo.",
  no_disponible: "No se pudo obtener la ubicación. No se registró el escaneo.",
  timeout: "La ubicación tardó demasiado. No se registró el escaneo.",
};

type Fase =
  | { fase: "reposo" }
  | { fase: "camara" }
  | { fase: "leyendo" }
  | { fase: "enviando" }
  | {
      fase: "resultado";
      resultado: Extract<ResultadoEscaneo, { ok: true }>;
      precisionM: number;
    }
  | { fase: "encolado"; puntoNombre: string | null }
  | { fase: "error"; mensaje: string; reenviar?: DatosEscaneo };

type Props = {
  ronda: RondaGuardia;
  /** ISO del instante actual fijado por el servidor. */
  ahora: string;
  tz?: string;
  precisionMaxM: number;
  enviar: (datos: DatosEscaneo) => Promise<ResultadoEscaneo>;
  /** Inyectables para tests. */
  ubicacion?: UbicacionConGate;
  fabrica?: FabricaEscaner;
};

export function RondaContainer(props: Props) {
  const { ronda } = props;
  const [puntos, setPuntos] = useState(ronda.puntos);
  const [estado, setEstado] = useState(ronda.estado);
  const [fase, setFase] = useState<Fase>({ fase: "reposo" });
  // Escaneos guardados en el dispositivo y todavia sin confirmar (offline).
  const [enCola, setEnCola] = useState<ReadonlySet<string>>(new Set());
  // El gate cuenta con un turno abierto: esta pantalla solo existe con turno.
  const ubicacion = useMemo(
    () =>
      props.ubicacion ??
      crearUbicacionConGate(crearUbicacionNavegador(), () => true),
    [props.ubicacion],
  );
  const enviando = useRef(false);

  const hechos = puntos.filter((p) => p.escaneado).length;
  const completa = estado === "completa";
  const abierta = estaAbierta({ ...ronda, estado }, props.ahora);
  const etiqueta = etiquetaEstado(estado);

  async function enviarDatos(datos: DatosEscaneo, precisionM: number) {
    setFase({ fase: "enviando" });
    const r = await props.enviar(datos);
    enviando.current = false;
    if (!r.ok && r.motivo === "encolado") {
      const id = r.puntoControlId;
      if (id) setEnCola((previos) => new Set(previos).add(id));
      return setFase({ fase: "encolado", puntoNombre: r.puntoNombre });
    }
    if (!r.ok) {
      return setFase({
        fase: "error",
        mensaje:
          r.motivo === "no_autorizado"
            ? "No tenés autorización para escanear en esta ronda."
            : "No se pudo registrar el escaneo. Revisá la conexión y reintentá.",
        reenviar: r.motivo === "error" ? datos : undefined,
      });
    }
    if (r.valido && r.puntoControlId) {
      const nuevos = puntos.map((p) =>
        p.id === r.puntoControlId ? { ...p, escaneado: true } : p,
      );
      setPuntos(nuevos);
      setEstado(nuevos.every((p) => p.escaneado) ? "completa" : "en_curso");
    }
    setFase({ fase: "resultado", resultado: r, precisionM });
  }

  async function alLeer(texto: string) {
    if (enviando.current) return;
    const token = extraerToken(texto);
    if (!token) {
      return setFase({
        fase: "error",
        mensaje:
          "El código leído no es un código de punto de control. Probá con el QR impreso del punto.",
      });
    }
    enviando.current = true;
    setFase({ fase: "leyendo" });
    const lectura = await leerPosicionParaEscaneo(ubicacion);
    if (lectura.estado === "sin_turno") {
      enviando.current = false;
      return setFase({
        fase: "error",
        mensaje: "Necesitás un turno abierto para escanear. Fichá tu ingreso.",
      });
    }
    if (lectura.estado === "error_ubicacion") {
      enviando.current = false;
      return setFase({ fase: "error", mensaje: MSG_UBICACION[lectura.codigo] });
    }
    await enviarDatos(
      {
        id: crypto.randomUUID(),
        qrToken: token,
        rondaEjecucionId: ronda.id,
        lat: lectura.posicion.lat,
        lng: lectura.posicion.lng,
        precisionM: lectura.posicion.precisionM,
        dispositivoEn: new Date().toISOString(),
      },
      lectura.posicion.precisionM,
    );
  }

  const ocupado = fase.fase === "leyendo" || fase.fase === "enviando";
  const puedeEscanear = abierta && !completa;

  return (
    <div className="flex flex-1 flex-col gap-5">
      <section
        aria-label="Ronda"
        className="bg-card space-y-3 rounded-2xl border-2 p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl leading-tight font-bold">
              {ronda.planNombre}
            </h1>
            <p className="text-muted-foreground text-sm tabular-nums">
              {formatearHora(ronda.programadaInicio, props.tz)} a{" "}
              {formatearHora(ronda.ventanaFin, props.tz)} hs
            </p>
          </div>
          <StatusBadge tono={etiqueta.tono}>{etiqueta.texto}</StatusBadge>
        </div>
        <BarraProgreso hechos={hechos} total={puntos.length} />
        <p className="text-base font-semibold tabular-nums">
          {hechos} de {puntos.length} puntos
        </p>
      </section>

      {fase.fase === "camara" && (
        <div className="space-y-3">
          <EscanerQr
            fabrica={props.fabrica}
            onLeido={alLeer}
            onError={() => {}}
          />
          <Button
            type="button"
            size="touch"
            variant="outline"
            className="w-full"
            onClick={() => setFase({ fase: "reposo" })}
          >
            <X /> Cancelar
          </Button>
        </div>
      )}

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
            {fase.reenviar && (
              <Button
                type="button"
                size="touch"
                onClick={() =>
                  void enviarDatos(fase.reenviar!, fase.reenviar!.precisionM)
                }
              >
                Reintentar envío
              </Button>
            )}
            <Button
              type="button"
              size="touch"
              variant="outline"
              onClick={() => setFase({ fase: "camara" })}
            >
              Escanear de nuevo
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
            onClick={() => setFase({ fase: "camara" })}
          >
            <ScanLine /> Escanear otro punto
          </Button>
          <Button
            type="button"
            size="touch"
            variant="outline"
            className="w-full"
            onClick={() => setFase({ fase: "reposo" })}
          >
            Listo
          </Button>
        </section>
      )}
      {fase.fase === "resultado" && (
        <ResultadoEscaneoVista
          resultado={fase.resultado}
          precisionM={fase.precisionM}
          precisionMaxM={props.precisionMaxM}
          onSiguiente={() =>
            setFase(completa ? { fase: "reposo" } : { fase: "camara" })
          }
          onReintentar={() => setFase({ fase: "camara" })}
        />
      )}

      {completa && fase.fase !== "resultado" && (
        <p
          role="status"
          className="border-exito/50 bg-exito-suave text-exito flex items-center gap-3 rounded-xl border-2 p-4 text-base font-semibold"
        >
          <CircleCheck className="size-6 shrink-0" aria-hidden="true" />
          Ronda completa. ¡Buen trabajo!
        </p>
      )}
      {!abierta && !completa && (
        <p className="border-advertencia/50 bg-advertencia-suave rounded-xl border-2 p-4 text-base font-medium">
          {estado === "pendiente" &&
          new Date(props.ahora) < new Date(ronda.programadaInicio)
            ? "Esta ronda todavía no empezó."
            : "Esta ronda ya cerró: no se pueden registrar más puntos."}
        </p>
      )}

      <PuntosRonda
        puntos={puntos.map((p) => ({
          ...p,
          enCola: !p.escaneado && (p.enCola || enCola.has(p.id)),
        }))}
        ordenObligatorio={ronda.ordenObligatorio}
      />

      {puedeEscanear && fase.fase !== "camara" && (
        <div className="bg-background/95 sticky bottom-0 -mx-4 mt-auto border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
          <Button
            type="button"
            size="xl"
            disabled={ocupado}
            onClick={() => setFase({ fase: "camara" })}
          >
            <ScanLine />
            Escanear punto
          </Button>
        </div>
      )}
    </div>
  );
}
