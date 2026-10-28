import { Timer } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Card } from "@/shared/ui/card";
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

import {
  duracionTexto,
  type EstadoTurno,
  type TurnoPanel,
} from "../domain/panel";
import { CeldaEvento } from "./celda-evento";

const ESTADO: Record<
  EstadoTurno,
  { texto: string; tono: "ok" | "alerta" | "neutro" }
> = {
  abierto: { texto: "En turno", tono: "ok" },
  cerrado: { texto: "Cerrado", tono: "neutro" },
  sin_egreso: { texto: "Sin egreso", tono: "alerta" },
  sin_ingreso: { texto: "Sin ingreso", tono: "alerta" },
};

export function ListaTurnos({
  turnos,
  tz,
}: {
  turnos: TurnoPanel[];
  tz: string;
}) {
  if (turnos.length === 0) {
    return (
      <Card>
        <EmptyState
          icono={Timer}
          titulo="No hay fichajes en este período"
          descripcion="Probá con otro rango de fechas, otro objetivo u otro guardia."
        />
      </Card>
    );
  }
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Guardia</TableHead>
            <TableHead>Ingreso</TableHead>
            <TableHead>Egreso</TableHead>
            <TableHead>Duración</TableHead>
            <TableHead className="px-4">Estado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {turnos.map((t) => {
            const estado = ESTADO[t.estado];
            return (
              <TableRow
                key={t.clave}
                data-estado={t.estado}
                className={cn(
                  "align-top",
                  t.estado === "abierto" &&
                    "bg-exito-suave/60 hover:bg-exito-suave shadow-[inset_3px_0_0_var(--exito)]",
                )}
              >
                <TableCell className="px-4 py-3 align-top">
                  <p className="font-medium">{t.guardia}</p>
                  <p className="text-muted-foreground text-xs">{t.objetivo}</p>
                </TableCell>
                <TableCell className="py-3 align-top">
                  {t.ingreso ? (
                    <CeldaEvento
                      evento={t.ingreso}
                      guardia={t.guardia}
                      tz={tz}
                    />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="py-3 align-top">
                  {t.egreso ? (
                    <CeldaEvento
                      evento={t.egreso}
                      guardia={t.guardia}
                      tz={tz}
                    />
                  ) : t.estado === "abierto" ? (
                    <span className="text-muted-foreground text-sm">
                      Sin egreso todavía
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="py-3 align-top tabular-nums">
                  {duracionTexto(t.duracionMin)}
                </TableCell>
                <TableCell className="px-4 py-3 align-top">
                  <StatusBadge tono={estado.tono}>{estado.texto}</StatusBadge>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
