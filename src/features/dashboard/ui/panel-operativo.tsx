import {
  CalendarClock,
  ClipboardList,
  Megaphone,
  ScanLine,
  ShieldAlert,
  TimerOff,
  TriangleAlert,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { GravedadBadge } from "@/features/novedades/ui/gravedad-badge";
import { etiquetaEstado } from "@/features/rondas/domain/plan";
import { cn } from "@/shared/lib/utils";
import { iniciales } from "@/shared/lib/texto";
import {
  formatearFechaHora,
  formatearHora,
  TZ_POR_DEFECTO,
} from "@/shared/tiempo/formato";
import { Card, CardHeader, CardTitle } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { StatusBadge } from "@/shared/ui/status-badge";

import {
  conteoConTope,
  contarCriticas,
  contarRondas,
  esCritica,
  ordenarRondasPorAtencion,
  progresoRonda,
  textoMotivoPanel,
  type DatosPanel,
  type EscaneoInvalido,
  type GuardiaEnTurno,
  type NovedadReciente,
  type RondaHoy,
} from "../domain/panel";
import { FiltroObjetivo, type OpcionObjetivo } from "./filtro-objetivo";

// Tope de las listas acotadas del servidor (ver application/consultas.ts): el indicador
// marca "15+" cuando la lista llega al tope.
const TOPE_LISTAS = 15;

type Tono = "neutro" | "info" | "alerta" | "peligro";

const TONO_ICONO: Record<Tono, string> = {
  neutro: "bg-primary/10 text-primary",
  info: "bg-info-suave text-info",
  alerta: "bg-advertencia-suave text-advertencia",
  peligro: "bg-peligro-suave text-peligro",
};
const TONO_BORDE: Record<Tono, string> = {
  neutro: "",
  info: "",
  alerta: "border-advertencia/40",
  peligro: "border-peligro/40",
};

function Indicador({
  etiqueta,
  valor,
  icono: Icono,
  tono,
}: {
  etiqueta: string;
  valor: string;
  icono: LucideIcon;
  tono: Tono;
}) {
  return (
    <li data-tono={tono}>
      <Card className={cn("h-full gap-2 px-4 py-4", TONO_BORDE[tono])}>
        <div className="flex items-start justify-between gap-2">
          <p className="text-muted-foreground text-sm leading-tight">
            {etiqueta}
          </p>
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg",
              TONO_ICONO[tono],
            )}
          >
            <Icono className="size-4" aria-hidden="true" />
          </span>
        </div>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {valor}
        </p>
      </Card>
    </li>
  );
}

function Seccion({
  id,
  titulo,
  descripcion,
  children,
}: {
  id: string;
  titulo: string;
  descripcion?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>
            <h2 id={id}>{titulo}</h2>
          </CardTitle>
          {descripcion && (
            <p className="text-muted-foreground text-sm">{descripcion}</p>
          )}
        </CardHeader>
        {children}
      </Card>
    </section>
  );
}

const enObjetivo = (nombre: string | null) => (nombre ? ` en ${nombre}` : "");

function ListaGuardias({
  guardias,
  tz,
  objetivoNombre,
}: {
  guardias: GuardiaEnTurno[];
  tz: string;
  objetivoNombre: string | null;
}) {
  return (
    <Seccion
      id="panel-guardias"
      titulo="Guardias en turno ahora"
      descripcion={
        guardias.length === 0
          ? undefined
          : `${guardias.length} ${guardias.length === 1 ? "guardia" : "guardias"}`
      }
    >
      {guardias.length === 0 ? (
        <EmptyState
          icono={Users}
          titulo="Nadie está en turno"
          descripcion={`Cuando un guardia fiche su ingreso${enObjetivo(objetivoNombre)} va a aparecer acá.`}
        />
      ) : (
        <ul className="divide-y">
          {guardias.map((g) => (
            <li key={g.guardiaId} className="flex items-center gap-3 px-4 py-3">
              <span
                aria-hidden="true"
                className="bg-primary/10 text-primary grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold"
              >
                {iniciales(g.guardia)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{g.guardia}</p>
                <p className="text-muted-foreground truncate text-sm">
                  {g.objetivo}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <p className="text-muted-foreground text-sm tabular-nums">
                  Desde las {formatearHora(g.desde, tz)}
                </p>
                <div className="flex flex-wrap justify-end gap-1">
                  {g.fueraDeZona && (
                    <StatusBadge tono="alerta">Fuera de zona</StatusBadge>
                  )}
                  {g.precisionBaja && (
                    <StatusBadge tono="alerta">Precisión baja</StatusBadge>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

function ListaRondas({
  rondas,
  tz,
  objetivoNombre,
  mostrarObjetivo,
}: {
  rondas: RondaHoy[];
  tz: string;
  objetivoNombre: string | null;
  mostrarObjetivo: boolean;
}) {
  const ordenadas = ordenarRondasPorAtencion(rondas);
  return (
    <Seccion
      id="panel-rondas"
      titulo="Rondas de hoy"
      descripcion={
        rondas.length === 0
          ? undefined
          : `${rondas.length} programadas · lo que requiere atención va primero`
      }
    >
      {ordenadas.length === 0 ? (
        <EmptyState
          icono={CalendarClock}
          titulo="No hay rondas programadas hoy"
          descripcion={`Las ejecuciones se generan a partir de los planes activos${enObjetivo(objetivoNombre)}.`}
        />
      ) : (
        <ul className="divide-y">
          {ordenadas.map((r) => {
            const estado = etiquetaEstado(r.estadoEfectivo);
            const avance =
              r.puntosTotal > 0 ? (r.puntosOk / r.puntosTotal) * 100 : 0;
            return (
              <li key={r.id} className="flex items-center gap-4 px-4 py-3">
                <p className="text-muted-foreground w-28 shrink-0 text-sm tabular-nums">
                  {formatearHora(r.programadaInicio, tz)}–
                  {formatearHora(r.ventanaFin, tz)}
                </p>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/panel/rondas/ejecuciones/${r.id}`}
                    className="block truncate font-medium hover:underline focus-visible:underline"
                  >
                    {r.plan}
                  </Link>
                  {mostrarObjetivo && (
                    <p className="text-muted-foreground truncate text-sm">
                      {r.objetivo}
                    </p>
                  )}
                </div>
                <div className="hidden w-32 shrink-0 sm:block">
                  <p className="text-muted-foreground mb-1 text-xs tabular-nums">
                    {progresoRonda(r)} puntos
                  </p>
                  <div
                    aria-hidden="true"
                    className="bg-muted h-1.5 overflow-hidden rounded-full"
                  >
                    <div
                      className="bg-primary h-full rounded-full"
                      style={{ width: `${avance}%` }}
                    />
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge tono={estado.tono}>{estado.texto}</StatusBadge>
                  {r.sincronizadaTarde && (
                    <StatusBadge tono="info">Sincronizada tarde</StatusBadge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Seccion>
  );
}

function ListaNovedades({
  novedades,
  tz,
  objetivoNombre,
  mostrarObjetivo,
}: {
  novedades: NovedadReciente[];
  tz: string;
  objetivoNombre: string | null;
  mostrarObjetivo: boolean;
}) {
  return (
    <Seccion
      id="panel-novedades"
      titulo="Novedades recientes"
      descripcion={
        novedades.length === 0 ? undefined : "Las más nuevas primero"
      }
    >
      {novedades.length === 0 ? (
        <EmptyState
          icono={Megaphone}
          titulo="Sin novedades registradas"
          descripcion={`Cuando un guardia registre una novedad${enObjetivo(objetivoNombre)} va a aparecer acá, con su gravedad.`}
        />
      ) : (
        <ul className="divide-y">
          {novedades.map((n) => {
            const critica = esCritica(n.gravedad);
            return (
              <li
                key={n.id}
                data-critica={critica ? "true" : undefined}
                className={cn(
                  "space-y-1.5 px-4 py-3",
                  critica &&
                    "bg-peligro-suave/60 border-l-peligro border-l-4 pl-3",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <GravedadBadge gravedad={n.gravedad} />
                  <span className="font-medium">{n.tipo}</span>
                  {critica && (
                    <span className="text-peligro inline-flex items-center gap-1 text-xs font-semibold">
                      <ShieldAlert className="size-3.5" aria-hidden="true" />
                      Atención inmediata
                    </span>
                  )}
                  {n.corregida && (
                    <StatusBadge tono="neutro">Corregida</StatusBadge>
                  )}
                </div>
                <Link
                  href={`/panel/novedades/${n.id}`}
                  className="line-clamp-2 text-sm hover:underline focus-visible:underline"
                >
                  {n.texto}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {n.guardia}
                  {mostrarObjetivo ? ` · ${n.objetivo}` : ""} ·{" "}
                  {formatearFechaHora(n.servidorEn, tz)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Seccion>
  );
}

function ListaEscaneos({
  escaneos,
  tz,
  objetivoNombre,
}: {
  escaneos: EscaneoInvalido[];
  tz: string;
  objetivoNombre: string | null;
}) {
  return (
    <Seccion
      id="panel-escaneos"
      titulo="Escaneos inválidos de hoy"
      descripcion={
        escaneos.length === 0
          ? undefined
          : "Se guardan igual, pero no cuentan para la ronda"
      }
    >
      {escaneos.length === 0 ? (
        <EmptyState
          icono={ScanLine}
          titulo="Sin escaneos inválidos hoy"
          descripcion={`Los escaneos fuera de radio, de ventana o de orden${enObjetivo(objetivoNombre)} aparecen acá.`}
        />
      ) : (
        <ul className="divide-y">
          {escaneos.map((e) => (
            <li key={e.id} className="space-y-1.5 px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {e.motivos.map((m) => (
                  <StatusBadge key={m} tono="peligro">
                    {textoMotivoPanel(m)}
                  </StatusBadge>
                ))}
                {e.relojSospechoso && (
                  <StatusBadge tono="alerta">Reloj sospechoso</StatusBadge>
                )}
              </div>
              <p className="text-sm">
                <span className="font-medium">{e.guardia}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {e.punto ?? "Punto no identificado"}
                  {e.objetivo ? ` · ${e.objetivo}` : ""}
                </span>
              </p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {formatearHora(e.servidorEn, tz)}
                {e.distanciaM !== null
                  ? ` · a ${Math.round(e.distanciaM)} m del punto`
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

/**
 * Dashboard operativo del supervisor (R7.1, R7.3, R7.4). Presentacional: recibe los datos ya
 * resueltos (y el filtro vigente) y no sabe de Supabase, Realtime ni sondeo. Solo hechos de
 * fichaje, escaneo y novedad; nunca posiciones continuas.
 */
export function PanelOperativo({
  datos,
  objetivos,
  objetivoId,
  tz = TZ_POR_DEFECTO,
  alFiltrar,
  estadoVivo,
}: {
  datos: DatosPanel;
  objetivos: readonly OpcionObjetivo[];
  objetivoId: string | null;
  tz?: string;
  alFiltrar: (objetivoId: string | null) => void;
  /** Indicador de actualizacion en vivo (lo arma el contenedor). */
  estadoVivo?: ReactNode;
}) {
  const conteo = contarRondas(datos.rondas);
  const criticas = contarCriticas(datos.novedades);
  const objetivoNombre =
    objetivos.find((o) => o.id === objetivoId)?.nombre ?? null;
  const mostrarObjetivo = objetivoId === null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FiltroObjetivo
          objetivos={objetivos}
          valor={objetivoId}
          alCambiar={alFiltrar}
        />
        {estadoVivo}
      </div>

      <ul
        aria-label="Indicadores"
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
      >
        <Indicador
          etiqueta="Guardias en turno"
          valor={String(datos.enTurno.length)}
          icono={UserCheck}
          tono="neutro"
        />
        <Indicador
          etiqueta="Rondas pendientes"
          valor={String(conteo.pendiente)}
          icono={CalendarClock}
          tono="info"
        />
        <Indicador
          etiqueta="Rondas vencidas"
          valor={String(conteo.vencida)}
          icono={TimerOff}
          tono={conteo.vencida > 0 ? "peligro" : "neutro"}
        />
        <Indicador
          etiqueta="Rondas incompletas"
          valor={String(conteo.incompleta)}
          icono={ClipboardList}
          tono={conteo.incompleta > 0 ? "alerta" : "neutro"}
        />
        <Indicador
          etiqueta="Novedades críticas"
          valor={conteoConTope(criticas, TOPE_LISTAS)}
          icono={ShieldAlert}
          tono={criticas > 0 ? "peligro" : "neutro"}
        />
        <Indicador
          etiqueta="Escaneos inválidos hoy"
          valor={conteoConTope(datos.escaneosInvalidos.length, TOPE_LISTAS)}
          icono={TriangleAlert}
          tono={datos.escaneosInvalidos.length > 0 ? "alerta" : "neutro"}
        />
      </ul>

      <div className="grid items-start gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <ListaNovedades
            novedades={datos.novedades}
            tz={tz}
            objetivoNombre={objetivoNombre}
            mostrarObjetivo={mostrarObjetivo}
          />
          <ListaRondas
            rondas={datos.rondas}
            tz={tz}
            objetivoNombre={objetivoNombre}
            mostrarObjetivo={mostrarObjetivo}
          />
        </div>
        <div className="space-y-6 xl:col-span-2">
          <ListaGuardias
            guardias={datos.enTurno}
            tz={tz}
            objetivoNombre={objetivoNombre}
          />
          <ListaEscaneos
            escaneos={datos.escaneosInvalidos}
            tz={tz}
            objetivoNombre={objetivoNombre}
          />
        </div>
      </div>

      <p className="text-muted-foreground text-xs">
        Se muestran solo hechos de fichaje y escaneo. Sin seguimiento GPS
        continuo: la posición solo se registra en esos momentos.
      </p>
    </div>
  );
}
