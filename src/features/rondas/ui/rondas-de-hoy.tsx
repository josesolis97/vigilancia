import { CalendarClock } from "lucide-react";
import Link from "next/link";

import { Card, CardHeader, CardTitle, CardDescription } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { StatusBadge } from "@/shared/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/table";
import { formatearHora } from "@/shared/tiempo/formato";

import type { EjecucionHoy } from "../application/consultas";
import { etiquetaEstado } from "../domain/plan";

export function RondasDeHoy({
  ejecuciones,
  tz,
}: {
  ejecuciones: EjecucionHoy[];
  tz?: string;
}) {
  const pendientes = ejecuciones.filter((e) => e.estado === "pendiente").length;
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>
          <h2>Rondas de hoy</h2>
        </CardTitle>
        <CardDescription>
          {ejecuciones.length === 0
            ? "Ejecuciones generadas a partir de los planes activos."
            : `${pendientes} pendientes de ${ejecuciones.length}`}
        </CardDescription>
      </CardHeader>
      {ejecuciones.length === 0 ? (
        <EmptyState
          icono={CalendarClock}
          titulo="No hay rondas programadas para hoy"
          descripcion="Las ejecuciones se generan cada 15 minutos para las próximas 24 horas, y al ingresar un guardia."
        />
      ) : (
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-4">Inicio</TableHead>
              <TableHead className="hidden sm:table-cell">Cierra</TableHead>
              <TableHead>Ronda</TableHead>
              <TableHead className="hidden md:table-cell">Objetivo</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ejecuciones.map((e) => {
              const estado = etiquetaEstado(e.estado);
              return (
                <TableRow key={e.id} className="h-12">
                  <TableCell className="px-4 font-mono text-sm font-medium">
                    {formatearHora(e.programadaInicio, tz)}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden font-mono text-sm sm:table-cell">
                    {formatearHora(e.ventanaFin, tz)}
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link
                      href={`/panel/rondas/ejecuciones/${e.id}`}
                      className="hover:underline focus-visible:underline"
                    >
                      {e.planNombre}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    {e.objetivoNombre}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tono={estado.tono}>
                        {estado.texto}
                      </StatusBadge>
                      {e.sincronizadaTarde && (
                        <StatusBadge tono="info">
                          Sincronizada tarde
                        </StatusBadge>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
