import { MapPinned, QrCode, UserCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { Card, CardHeader, CardTitle, CardContent } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { formatearHora } from "@/shared/tiempo/formato";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/table";

import type { Resumen } from "../application/resumen";

function Indicador({
  etiqueta,
  valor,
  icono: Icono,
  href,
}: {
  etiqueta: string;
  valor: number;
  icono: LucideIcon;
  href?: string;
}) {
  const contenido = (
    <Card className="gap-3 py-5 transition-colors hover:border-primary/40">
      <CardContent className="flex items-start justify-between gap-3 px-5">
        <div className="space-y-1">
          <p className="text-muted-foreground text-sm">{etiqueta}</p>
          <p className="text-3xl font-semibold tracking-tight tabular-nums">
            {valor}
          </p>
        </div>
        <span className="bg-primary/10 text-primary grid size-10 place-items-center rounded-lg">
          <Icono className="size-5" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  );
  return href ? (
    <Link href={href} className="focus-visible:rounded-xl">
      {contenido}
    </Link>
  ) : (
    contenido
  );
}

export function ResumenPanel({ resumen }: { resumen: Resumen }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Indicador
          etiqueta="Objetivos activos"
          valor={resumen.objetivosActivos}
          icono={MapPinned}
          href="/panel/objetivos"
        />
        <Indicador
          etiqueta="Puntos de control"
          valor={resumen.puntosActivos}
          icono={QrCode}
        />
        <Indicador
          etiqueta="Guardias en turno"
          valor={resumen.enTurno.length}
          icono={UserCheck}
        />
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>
            <h2>Guardias en turno ahora</h2>
          </CardTitle>
        </CardHeader>
        {resumen.enTurno.length === 0 ? (
          <EmptyState
            icono={Users}
            titulo="Nadie está en turno"
            descripcion="Cuando un guardia fiche su ingreso va a aparecer acá."
          />
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">Guardia</TableHead>
                <TableHead>Objetivo</TableHead>
                <TableHead>Desde</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resumen.enTurno.map((t) => (
                <TableRow key={`${t.guardia}-${t.desde}`} className="h-12">
                  <TableCell className="px-4 font-medium">
                    {t.guardia}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {t.objetivo}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatearHora(t.desde)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
