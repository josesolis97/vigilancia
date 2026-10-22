import { ChevronRight, MapPinned } from "lucide-react";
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

import type { Objetivo } from "../application/consultas";

export function ListaObjetivos({ objetivos }: { objetivos: Objetivo[] }) {
  if (objetivos.length === 0) {
    return (
      <Card>
        <EmptyState
          icono={MapPinned}
          titulo="No hay objetivos cargados"
          descripcion="Los objetivos son los puestos o sitios que se vigilan. Cuando se creen, van a aparecer acá."
        />
      </Card>
    );
  }
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Nombre</TableHead>
            <TableHead>Dirección</TableHead>
            <TableHead className="hidden md:table-cell">Ubicación</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Abrir</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {objetivos.map((o) => (
            <TableRow key={o.id} className="h-12">
              <TableCell className="px-4 font-medium">
                <Link
                  href={`/panel/objetivos/${o.id}`}
                  className="hover:text-primary focus-visible:text-primary underline-offset-4 hover:underline"
                >
                  {o.nombre}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {o.direccion ?? "—"}
              </TableCell>
              <TableCell className="text-muted-foreground hidden font-mono text-xs md:table-cell">
                {o.lat !== null && o.lng !== null
                  ? `${o.lat.toFixed(5)}, ${o.lng.toFixed(5)}`
                  : "Sin coordenadas"}
              </TableCell>
              <TableCell>
                <StatusBadge tono={o.activo ? "ok" : "neutro"}>
                  {o.activo ? "Activo" : "Inactivo"}
                </StatusBadge>
              </TableCell>
              <TableCell>
                <ChevronRight
                  className="text-muted-foreground size-4"
                  aria-hidden="true"
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
