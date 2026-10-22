import { Megaphone } from "lucide-react";

import { BotonAccion } from "@/shared/ui/boton-accion";
import { BotonConfirmar } from "@/shared/ui/boton-confirmar";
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

import { cambiarActivoTipo, eliminarTipo } from "../application/acciones-tipos";
import type { TipoNovedad } from "../application/consultas-tipos";
import { DialogoTipo } from "./dialogo-tipo";
import { GravedadBadge } from "./gravedad-badge";

export function ListaTipos({ tipos }: { tipos: TipoNovedad[] }) {
  if (tipos.length === 0) {
    return (
      <Card>
        <EmptyState
          icono={Megaphone}
          titulo="Todavía no hay tipos de novedad"
          descripcion="Creá los tipos que usan tus guardias (por ejemplo Robo, Portón abierto o Ronda sin novedad) con su gravedad."
        />
      </Card>
    );
  }
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4">Tipo</TableHead>
            <TableHead>Gravedad</TableHead>
            <TableHead className="hidden sm:table-cell">Foto</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead className="pr-4 text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tipos.map((t) => (
            <TableRow key={t.id}>
              <TableCell className="px-4 font-medium">{t.nombre}</TableCell>
              <TableCell>
                <GravedadBadge gravedad={t.gravedad} />
              </TableCell>
              <TableCell className="text-muted-foreground hidden sm:table-cell">
                {t.requiere_foto ? "Obligatoria" : "No requerida"}
              </TableCell>
              <TableCell>
                <StatusBadge tono={t.activo ? "ok" : "neutro"}>
                  {t.activo ? "Activo" : "Inactivo"}
                </StatusBadge>
              </TableCell>
              <TableCell className="pr-4">
                <div className="flex flex-wrap justify-end gap-2">
                  <DialogoTipo tipo={t} />
                  {t.activo ? (
                    <BotonConfirmar
                      accion={cambiarActivoTipo.bind(null, t.id, false)}
                      titulo={`¿Desactivar "${t.nombre}"?`}
                      descripcion="Deja de ofrecerse al registrar novedades nuevas. Las novedades ya registradas lo siguen mostrando."
                      etiquetaConfirmar="Desactivar tipo"
                      mensajeExito="Tipo desactivado."
                      tamano="xs"
                    >
                      Desactivar
                    </BotonConfirmar>
                  ) : (
                    <>
                      <BotonAccion
                        accion={cambiarActivoTipo.bind(null, t.id, true)}
                        mensajeExito="Tipo reactivado."
                        tamano="xs"
                      >
                        Reactivar
                      </BotonAccion>
                      <BotonConfirmar
                        accion={eliminarTipo.bind(null, t.id)}
                        titulo={`¿Eliminar "${t.nombre}"?`}
                        descripcion="Solo se puede eliminar si ninguna novedad lo usó. Si tiene historial, dejalo desactivado."
                        etiquetaConfirmar="Eliminar tipo"
                        mensajeExito="Tipo eliminado."
                        tamano="xs"
                      >
                        Eliminar
                      </BotonConfirmar>
                    </>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
