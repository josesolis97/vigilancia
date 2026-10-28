import { Megaphone } from "lucide-react";
import Link from "next/link";

import { formatearFechaHora } from "@/shared/tiempo/formato";
import { buttonVariants } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";
import { StatusBadge } from "@/shared/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/table";
import { Button } from "@/shared/ui/button";

import { fotosPendientes, type NovedadLibro } from "../domain/libro";
import { ETIQUETA_GRAVEDAD, GRAVEDADES } from "../domain/tipo-novedad";
import { GravedadBadge } from "./gravedad-badge";

type Props = {
  novedades: NovedadLibro[];
  corregidas: Set<string>;
  objetivos: { id: string; nombre: string }[];
  filtro: { objetivoId?: string; gravedad?: string };
  tz: string;
  pagina: number;
  hayMas: boolean;
};

function enlace(filtro: Props["filtro"], pagina: number): string {
  const q = new URLSearchParams();
  if (filtro.objetivoId) q.set("objetivo", filtro.objetivoId);
  if (filtro.gravedad) q.set("gravedad", filtro.gravedad);
  if (pagina > 1) q.set("pagina", String(pagina));
  const s = q.toString();
  return s ? `/panel/novedades?${s}` : "/panel/novedades";
}

export function LibroPanel({
  novedades,
  corregidas,
  objetivos,
  filtro,
  tz,
  pagina,
  hayMas,
}: Props) {
  const filtrado = Boolean(filtro.objetivoId || filtro.gravedad);
  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="objetivo">Objetivo</Label>
          <SelectNativo
            id="objetivo"
            name="objetivo"
            defaultValue={filtro.objetivoId ?? ""}
            className="min-w-48"
          >
            <option value="">Todos</option>
            {objetivos.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gravedad">Gravedad</Label>
          <SelectNativo
            id="gravedad"
            name="gravedad"
            defaultValue={filtro.gravedad ?? ""}
            className="min-w-40"
          >
            <option value="">Todas</option>
            {GRAVEDADES.map((g) => (
              <option key={g} value={g}>
                {ETIQUETA_GRAVEDAD[g]}
              </option>
            ))}
          </SelectNativo>
        </div>
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
        {filtrado && (
          <Link
            href="/panel/novedades"
            className={buttonVariants({ variant: "ghost" })}
          >
            Limpiar
          </Link>
        )}
      </form>

      {novedades.length === 0 ? (
        <Card>
          <EmptyState
            icono={Megaphone}
            titulo={
              filtrado
                ? "Ninguna novedad coincide con el filtro"
                : "Todavía no hay novedades"
            }
            descripcion={
              filtrado
                ? "Probá con otro objetivo o gravedad."
                : "Cuando los guardias registren novedades, van a aparecer acá, de la más reciente a la más antigua."
            }
          />
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">Fecha</TableHead>
                <TableHead>Gravedad</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="hidden lg:table-cell">Objetivo</TableHead>
                <TableHead className="hidden md:table-cell">Guardia</TableHead>
                <TableHead>Detalle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {novedades.map((n) => {
                const [fecha, hora] = formatearFechaHora(
                  n.servidorEn,
                  tz,
                ).split(" ");
                return (
                  <TableRow key={n.id} className="align-top">
                    <TableCell className="px-4 font-mono text-sm tabular-nums">
                      <div>{fecha}</div>
                      <div className="text-muted-foreground">{hora}</div>
                    </TableCell>
                    <TableCell>
                      <GravedadBadge gravedad={n.gravedad} />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{n.tipoNombre}</div>
                      {!n.tipoActivo && (
                        <div className="text-muted-foreground text-xs">
                          Tipo desactivado
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden lg:table-cell">
                      {n.objetivoNombre}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden md:table-cell">
                      {n.guardiaNombre}
                    </TableCell>
                    <TableCell className="max-w-md min-w-64 whitespace-normal">
                      <Link
                        href={`/panel/novedades/${n.id}`}
                        className="hover:text-primary line-clamp-2 underline-offset-4 hover:underline"
                      >
                        {n.texto}
                      </Link>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {n.corrigeA && (
                          <StatusBadge tono="info">Corrección</StatusBadge>
                        )}
                        {corregidas.has(n.id) && (
                          <StatusBadge tono="alerta">Corregida</StatusBadge>
                        )}
                        {fotosPendientes(n) > 0 && (
                          <StatusBadge tono="alerta">
                            {`Falta subir ${fotosPendientes(n)} ${fotosPendientes(n) === 1 ? "foto" : "fotos"}`}
                          </StatusBadge>
                        )}
                        {n.adjuntosSubidos > 0 && (
                          <span className="text-muted-foreground text-xs">
                            {n.adjuntosSubidos}{" "}
                            {n.adjuntosSubidos === 1 ? "foto" : "fotos"}
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {(pagina > 1 || hayMas) && (
        <nav
          aria-label="Paginación"
          className="flex items-center justify-between"
        >
          {pagina > 1 ? (
            <Link
              href={enlace(filtro, pagina - 1)}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm">Página {pagina}</span>
          {hayMas ? (
            <Link
              href={enlace(filtro, pagina + 1)}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Siguiente
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
