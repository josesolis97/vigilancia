import { ScanLine } from "lucide-react";

import { formatearHora } from "@/shared/tiempo/formato";
import { Card, CardHeader, CardTitle, CardDescription } from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";
import { StatusBadge } from "@/shared/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/table";

import type { EjecucionDetalle } from "../application/consultas-ejecucion";
import type { EscaneoConTardanza } from "../domain/detalle-ejecucion";
import { etiquetaMotivo } from "../domain/motivos";
import { etiquetaEstado } from "../domain/plan";
import { BarraProgreso } from "./rondas-guardia";

function hms(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).format(new Date(iso));
}

const metros = (n: number | null) => (n === null ? "—" : `${Math.round(n)} m`);

function FilasEscaneo({
  escaneos,
  tz,
}: {
  escaneos: EscaneoConTardanza[];
  tz: string;
}) {
  return escaneos.map((e) => (
    <TableRow key={e.id}>
      <TableCell className="px-4">{e.guardiaNombre}</TableCell>
      <TableCell className="font-mono text-sm tabular-nums">
        <div>{hms(e.dispositivoEn, tz)}</div>
        <div className="text-muted-foreground text-xs">
          servidor {hms(e.servidorEn, tz)}
        </div>
      </TableCell>
      <TableCell className="tabular-nums">{metros(e.distanciaM)}</TableCell>
      <TableCell className="tabular-nums">{metros(e.precisionM)}</TableCell>
      <TableCell>
        <div className="flex flex-col items-start gap-1.5">
          <StatusBadge tono={e.valido ? "ok" : "peligro"}>
            {e.valido ? "Válido" : "No válido"}
          </StatusBadge>
          {e.motivos.length > 0 && (
            <ul className="text-muted-foreground space-y-0.5 text-xs">
              {e.motivos.map((m) => (
                <li key={m}>{etiquetaMotivo(m)}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-1">
            {e.relojSospechoso && (
              <StatusBadge tono="alerta">Reloj sospechoso</StatusBadge>
            )}
            {e.llegoTarde && (
              <StatusBadge tono="info">Sincronizado tarde</StatusBadge>
            )}
            {e.origenUbicacion === "sin_gps" && (
              <StatusBadge tono="neutro">Sin GPS</StatusBadge>
            )}
            {e.origenUbicacion === "previa" && e.ubicacionEn && (
              <StatusBadge tono="neutro">
                Ubicación de las {hms(e.ubicacionEn, tz)}
              </StatusBadge>
            )}
          </div>
        </div>
      </TableCell>
    </TableRow>
  ));
}

const CABECERA = (
  <TableHeader className="bg-muted/50">
    <TableRow className="hover:bg-transparent">
      <TableHead className="px-4">Guardia</TableHead>
      <TableHead>Hora (dispositivo)</TableHead>
      <TableHead>Distancia</TableHead>
      <TableHead>Precisión</TableHead>
      <TableHead>Resultado</TableHead>
    </TableRow>
  </TableHeader>
);

export function DetalleEjecucion({
  ejecucion: e,
}: {
  ejecucion: EjecucionDetalle;
}) {
  const estado = etiquetaEstado(e.estado);
  const { resumen, filas, sueltos } = e.detalle;
  return (
    <div className="space-y-6">
      <PageHeader
        titulo={e.planNombre}
        descripcion={`${e.objetivoNombre} · ${formatearHora(e.programadaInicio, e.tz)} a ${formatearHora(e.ventanaFin, e.tz)} hs`}
        acciones={
          <>
            <StatusBadge tono={estado.tono}>{estado.texto}</StatusBadge>
            {e.sincronizadaTarde && (
              <StatusBadge tono="info">Ronda sincronizada tarde</StatusBadge>
            )}
          </>
        }
      />

      <Card className="gap-3 py-5">
        <CardHeader>
          <CardTitle>
            <h2>Progreso</h2>
          </CardTitle>
          <CardDescription>
            {resumen.puntosEscaneados} de {resumen.puntosTotales} puntos ·{" "}
            {resumen.validos} escaneos válidos, {resumen.invalidos} inválidos
            {e.ordenObligatorio ? " · orden obligatorio" : ""}
          </CardDescription>
        </CardHeader>
        <div className="px-6">
          <BarraProgreso
            hechos={resumen.puntosEscaneados}
            total={resumen.puntosTotales}
          />
        </div>
      </Card>

      {filas.map((f) => (
        <Card key={f.punto.id} className="gap-0 overflow-hidden py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-3">
              <span className="bg-muted text-muted-foreground grid size-7 place-items-center rounded-full text-sm font-bold tabular-nums">
                {f.punto.orden}
              </span>
              <h2>{f.punto.nombre}</h2>
              <StatusBadge tono={f.estado === "escaneado" ? "ok" : "neutro"}>
                {f.estado === "escaneado" ? "Escaneado" : "Pendiente"}
              </StatusBadge>
            </CardTitle>
          </CardHeader>
          {f.escaneos.length === 0 ? (
            <p className="text-muted-foreground flex items-center gap-2 px-6 py-5 text-sm">
              <ScanLine className="size-4" aria-hidden="true" />
              Sin escaneos para este punto.
            </p>
          ) : (
            <Table>
              {CABECERA}
              <TableBody>
                <FilasEscaneo escaneos={f.escaneos} tz={e.tz} />
              </TableBody>
            </Table>
          )}
        </Card>
      ))}

      {sueltos.length > 0 && (
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="border-b py-4">
            <CardTitle>
              <h2>Otros intentos</h2>
            </CardTitle>
            <CardDescription>
              Escaneos de códigos que no corresponden a un punto de esta ronda.
            </CardDescription>
          </CardHeader>
          <Table>
            {CABECERA}
            <TableBody>
              <FilasEscaneo escaneos={sueltos} tz={e.tz} />
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
