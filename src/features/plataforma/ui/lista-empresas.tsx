"use client";

import { Building2, Pause, Play } from "lucide-react";

import { ConfirmarAccion } from "@/features/usuarios/ui/confirmar-accion";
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

import { cambiarEstadoEmpresaAccion } from "../application/acciones";
import type { EmpresaFila } from "../application/consultas";

const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });

type Props = {
  empresas: EmpresaFila[];
  /** Empresa del operador: no se puede suspender (se quedaria afuera). */
  empresaPropiaId: string;
};

export function ListaEmpresas({ empresas, empresaPropiaId }: Props) {
  if (empresas.length === 0) {
    return (
      <Card>
        <EmptyState
          icono={Building2}
          titulo="Todavía no hay empresas"
          descripcion="Creá la primera con «Nueva empresa»."
        />
      </Card>
    );
  }
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Empresa</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead className="hidden sm:table-cell">Usuarios</TableHead>
            <TableHead className="hidden md:table-cell">Objetivos</TableHead>
            <TableHead className="px-4 text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {empresas.map((e) => {
            const propia = e.id === empresaPropiaId;
            return (
              <TableRow
                key={e.id}
                className={e.activa ? "min-h-14" : "bg-muted/30 min-h-14"}
              >
                <TableCell className="px-4">
                  <p className="font-medium">
                    {e.nombre}
                    {propia && (
                      <span className="text-muted-foreground ml-2 text-xs font-normal">
                        (tu empresa)
                      </span>
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Alta: {fecha.format(new Date(e.creadaEn))}
                  </p>
                </TableCell>
                <TableCell>
                  <StatusBadge tono={e.activa ? "ok" : "peligro"}>
                    {e.activa ? "Activa" : "Suspendida"}
                  </StatusBadge>
                </TableCell>
                <TableCell className="hidden text-sm sm:table-cell">
                  {e.guardias} guardias · {e.supervisores} supervisores ·{" "}
                  {e.admins} admins
                </TableCell>
                <TableCell className="hidden text-sm md:table-cell">
                  {e.objetivos}
                </TableCell>
                <TableCell className="px-4 text-right">
                  {propia ? (
                    <span className="text-muted-foreground text-xs">—</span>
                  ) : e.activa ? (
                    <ConfirmarAccion
                      titulo={`¿Suspender ${e.nombre}?`}
                      descripcion="Todos sus usuarios pierden el acceso al instante, incluidos los guardias en turno. Los datos se conservan y podés reactivarla cuando quieras."
                      etiquetaConfirmar="Suspender"
                      mensajeExito="Empresa suspendida."
                      destructivo
                      ejecutar={() => cambiarEstadoEmpresaAccion(e.id, false)}
                    >
                      <Pause className="size-4" /> Suspender
                    </ConfirmarAccion>
                  ) : (
                    <ConfirmarAccion
                      titulo={`¿Reactivar ${e.nombre}?`}
                      descripcion="Sus usuarios activos vuelven a tener acceso con sus mismas contraseñas."
                      etiquetaConfirmar="Reactivar"
                      mensajeExito="Empresa reactivada."
                      ejecutar={() => cambiarEstadoEmpresaAccion(e.id, true)}
                    >
                      <Play className="size-4" /> Reactivar
                    </ConfirmarAccion>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
