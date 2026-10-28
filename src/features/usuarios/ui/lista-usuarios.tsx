"use client";

import { Search, SearchX, Users } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { Input } from "@/shared/ui/input";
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

import type { ObjetivoOpcion, UsuarioFila } from "../application/consultas";
import { filtrarUsuarios } from "../domain/reglas";
import { AccionesUsuario } from "./acciones-usuario";

const ETIQUETA_ROL = {
  guardia: "Guardia",
  supervisor: "Supervisor",
  admin: "Administrador",
} as const;

type Props = {
  usuarios: UsuarioFila[];
  /** Objetivos activos para asignar a guardias. */
  objetivos: ObjetivoOpcion[];
  usuarioActualId: string;
};

export function ListaUsuarios({ usuarios, objetivos, usuarioActualId }: Props) {
  const [texto, setTexto] = useState("");
  const [rol, setRol] = useState("todos");
  const visibles = useMemo(
    () => filtrarUsuarios(usuarios, { texto, rol }),
    [usuarios, texto, rol],
  );

  if (usuarios.length === 0) {
    return (
      <Card>
        <EmptyState
          icono={Users}
          titulo="Todavía no hay usuarios"
          descripcion="Creá el primero con «Nuevo usuario»."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Buscar por nombre o email"
            placeholder="Buscar por nombre o email"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="sm:w-52">
          <SelectNativo
            aria-label="Filtrar por rol"
            value={rol}
            onChange={(e) => setRol(e.target.value)}
          >
            <option value="todos">Todos los roles</option>
            <option value="guardia">Guardias</option>
            <option value="supervisor">Supervisores</option>
            <option value="admin">Administradores</option>
          </SelectNativo>
        </div>
      </div>

      {visibles.length === 0 ? (
        <Card>
          <EmptyState
            icono={SearchX}
            titulo="Ningún usuario coincide con el filtro"
            descripcion="Probá con otra búsqueda o limpiá los filtros."
            accion={
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setTexto("");
                  setRol("todos");
                }}
              >
                Limpiar filtros
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">Usuario</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="hidden lg:table-cell">
                  Objetivos
                </TableHead>
                <TableHead className="px-4 text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibles.map((u) => (
                <TableRow
                  key={u.id}
                  className={u.activo ? "min-h-14" : "bg-muted/30 min-h-14"}
                >
                  <TableCell className="px-4">
                    <p className="font-medium">
                      {u.nombre}
                      {u.id === usuarioActualId && (
                        <span className="text-muted-foreground ml-2 text-xs font-normal">
                          (vos)
                        </span>
                      )}
                    </p>
                    <p className="text-muted-foreground text-xs">{u.email}</p>
                  </TableCell>
                  <TableCell>{ETIQUETA_ROL[u.rol]}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <StatusBadge tono={u.activo ? "ok" : "neutro"}>
                        {u.activo ? "Activo" : "Inactivo"}
                      </StatusBadge>
                      {u.debeCambiarClave && u.activo && (
                        <StatusBadge tono="alerta">Clave temporal</StatusBadge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {u.rol === "guardia" && u.objetivos.length > 0 ? (
                      <ul className="flex flex-wrap gap-1">
                        {u.objetivos.map((o) => (
                          <li
                            key={o.id}
                            className="bg-muted rounded-md px-2 py-0.5 text-xs"
                          >
                            {o.nombre}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        {u.rol === "guardia" ? "Sin objetivos" : "—"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="px-4">
                    <AccionesUsuario
                      usuario={u}
                      objetivos={objetivos}
                      esPropio={u.id === usuarioActualId}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
