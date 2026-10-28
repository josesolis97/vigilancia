import { ClipboardCheck } from "lucide-react";
import Link from "next/link";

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
import { formatearFechaHora } from "@/shared/tiempo/formato";

import type { PlanListado } from "../application/consultas";
import { describirFrecuencia } from "../domain/plan";

function agruparPorObjetivo(planes: PlanListado[]) {
  const grupos = new Map<string, { nombre: string; planes: PlanListado[] }>();
  for (const p of planes) {
    const g = grupos.get(p.objetivoId) ?? {
      nombre: p.objetivoNombre,
      planes: [],
    };
    g.planes.push(p);
    grupos.set(p.objetivoId, g);
  }
  return [...grupos.entries()];
}

const plural = (n: number, uno: string, varios: string) =>
  `${n} ${n === 1 ? uno : varios}`;

export function ListaPlanes({
  planes,
  tz,
}: {
  planes: PlanListado[];
  tz?: string;
}) {
  if (planes.length === 0) {
    return (
      <Card>
        <EmptyState
          icono={ClipboardCheck}
          titulo="Todavía no hay planes de ronda"
          descripcion="Un plan define qué puntos recorrer, con qué frecuencia y dentro de qué ventana. Cuando se cree, van a aparecer acá sus próximas ejecuciones."
        />
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      {agruparPorObjetivo(planes).map(([objetivoId, grupo]) => (
        <section key={objetivoId} className="space-y-2">
          <h2 className="text-base font-semibold">{grupo.nombre}</h2>
          <Card className="gap-0 overflow-hidden py-0">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4">Plan</TableHead>
                  <TableHead>Frecuencia</TableHead>
                  <TableHead className="hidden lg:table-cell">
                    Ventana
                  </TableHead>
                  <TableHead>Puntos</TableHead>
                  <TableHead className="hidden md:table-cell">
                    Próximas
                  </TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grupo.planes.map((p) => (
                  <TableRow key={p.id} className="h-14">
                    <TableCell className="px-4 font-medium">
                      <Link
                        href={`/panel/rondas/${p.id}`}
                        className="hover:text-primary focus-visible:text-primary underline-offset-4 hover:underline"
                      >
                        {p.nombre}
                      </Link>
                      {p.ordenObligatorio && (
                        <p className="text-muted-foreground text-xs font-normal">
                          Orden obligatorio
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {describirFrecuencia(p)}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden lg:table-cell">
                      {p.ventana_min} min + {p.tolerancia_min} min de tolerancia
                    </TableCell>
                    <TableCell>
                      {p.totalPuntos === 0 ? (
                        <StatusBadge tono="alerta">Sin puntos</StatusBadge>
                      ) : (
                        plural(p.totalPuntos, "punto", "puntos")
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {p.proximas.length === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <ul className="flex flex-wrap gap-1.5">
                          {p.proximas.map((iso) => (
                            <li
                              key={iso}
                              className="bg-muted text-muted-foreground rounded-md px-1.5 py-0.5 font-mono text-xs"
                            >
                              {formatearFechaHora(iso, tz)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tono={p.activo ? "ok" : "neutro"}>
                        {p.activo ? "Activo" : "Inactivo"}
                      </StatusBadge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </section>
      ))}
    </div>
  );
}
