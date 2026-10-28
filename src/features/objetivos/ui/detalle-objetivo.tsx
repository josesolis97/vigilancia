import { Printer, QrCode, UserMinus, Users } from "lucide-react";
import Link from "next/link";

import { BotonAccion } from "@/shared/ui/boton-accion";
import { BotonConfirmar } from "@/shared/ui/boton-confirmar";
import { buttonVariants } from "@/shared/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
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
import { cn } from "@/shared/lib/utils";

import {
  asignarGuardia,
  cambiarActivo,
  cambiarInterior,
  quitarGuardia,
  regenerarToken,
} from "../application/acciones";
import type { Guardia, Objetivo, Punto } from "../application/consultas";
import { AsignarGuardia } from "./asignar-guardia";
import { FormularioPunto } from "./formularios";

type Props = {
  objetivo: Objetivo;
  puntos: Punto[];
  asignados: Guardia[];
  disponibles: Guardia[];
  esAdmin: boolean;
};

export function DetalleObjetivo({
  objetivo,
  puntos,
  asignados,
  disponibles,
  esAdmin,
}: Props) {
  const o = objetivo.id;
  return (
    <>
      <PageHeader
        titulo={objetivo.nombre}
        descripcion={objetivo.direccion ?? "Sin dirección cargada"}
        acciones={
          <>
            <StatusBadge tono={objetivo.activo ? "ok" : "neutro"}>
              {objetivo.activo ? "Activo" : "Inactivo"}
            </StatusBadge>
            {puntos.length > 0 && (
              <Link
                href={`/panel/objetivos/${o}/qr`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Printer className="size-4" /> Imprimir QR
              </Link>
            )}
            {esAdmin &&
              (objetivo.activo ? (
                <BotonConfirmar
                  accion={cambiarActivo.bind(null, "objetivo", o, false, o)}
                  titulo="¿Desactivar este objetivo?"
                  descripcion="Los guardias dejarán de poder fichar en este objetivo. Podés reactivarlo cuando quieras."
                  etiquetaConfirmar="Desactivar objetivo"
                  mensajeExito="Objetivo desactivado."
                >
                  Desactivar objetivo
                </BotonConfirmar>
              ) : (
                <BotonAccion
                  accion={cambiarActivo.bind(null, "objetivo", o, true, o)}
                  mensajeExito="Objetivo reactivado."
                >
                  Reactivar objetivo
                </BotonAccion>
              ))}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="gap-0 overflow-hidden py-0 lg:order-1">
          <CardHeader className="border-b py-4">
            <CardTitle>
              <h2>Puntos de control</h2>
            </CardTitle>
            <CardDescription>
              Lugares donde el guardia escanea el QR durante la ronda.
            </CardDescription>
          </CardHeader>
          {puntos.length === 0 ? (
            <EmptyState
              icono={QrCode}
              titulo="Sin puntos de control"
              descripcion={
                esAdmin
                  ? "Agregá el primer punto con el formulario de abajo."
                  : "Todavía no se cargaron puntos para este objetivo."
              }
            />
          ) : (
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4">Punto</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    Coordenadas
                  </TableHead>
                  <TableHead>Radio</TableHead>
                  <TableHead>Estado</TableHead>
                  {esAdmin && (
                    <TableHead className="pr-4 text-right">Acciones</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {puntos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="px-4 font-medium">
                      <div className="flex flex-wrap items-center gap-2">
                        {p.nombre}
                        {p.interior && (
                          <StatusBadge tono="info">Interior</StatusBadge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden font-mono text-xs sm:table-cell">
                      {p.lat}, {p.lng}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {p.radio_m} m
                    </TableCell>
                    <TableCell>
                      <StatusBadge tono={p.activo ? "ok" : "neutro"}>
                        {p.activo ? "Activo" : "Inactivo"}
                      </StatusBadge>
                    </TableCell>
                    {esAdmin && (
                      <TableCell className="pr-4">
                        <div className="flex justify-end gap-2">
                          {p.activo ? (
                            <BotonConfirmar
                              accion={cambiarActivo.bind(
                                null,
                                "punto_control",
                                p.id,
                                false,
                                o,
                              )}
                              titulo={`¿Desactivar "${p.nombre}"?`}
                              descripcion="El punto deja de aceptar escaneos y no se incluye en los QR a imprimir."
                              etiquetaConfirmar="Desactivar punto"
                              mensajeExito="Punto desactivado."
                              tamano="xs"
                            >
                              Desactivar
                            </BotonConfirmar>
                          ) : (
                            <BotonAccion
                              accion={cambiarActivo.bind(
                                null,
                                "punto_control",
                                p.id,
                                true,
                                o,
                              )}
                              mensajeExito="Punto reactivado."
                              tamano="xs"
                            >
                              Reactivar
                            </BotonAccion>
                          )}
                          <BotonAccion
                            accion={cambiarInterior.bind(
                              null,
                              p.id,
                              !p.interior,
                              o,
                            )}
                            mensajeExito={
                              p.interior
                                ? "El punto vuelve a exigir ubicación."
                                : "Punto marcado como interior: vale sin GPS."
                            }
                            tamano="xs"
                          >
                            {p.interior ? "Quitar interior" : "Marcar interior"}
                          </BotonAccion>
                          <BotonConfirmar
                            accion={regenerarToken.bind(null, p.id, o)}
                            titulo={`¿Regenerar el QR de "${p.nombre}"?`}
                            descripcion="El código impreso actual dejará de funcionar. Vas a tener que imprimir y reemplazar el QR."
                            etiquetaConfirmar="Regenerar QR"
                            mensajeExito="QR regenerado."
                            tamano="xs"
                          >
                            Regenerar QR
                          </BotonConfirmar>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Card className="lg:order-2 lg:self-start">
          <CardHeader>
            <CardTitle>
              <h2>Guardias asignados</h2>
            </CardTitle>
            <CardDescription>
              Solo ellos pueden fichar en este objetivo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {asignados.length === 0 ? (
              <EmptyState
                icono={Users}
                titulo="Sin guardias asignados"
                className="py-6"
              />
            ) : (
              <ul className="divide-y rounded-lg border">
                {asignados.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <span className="truncate font-medium">{g.nombre}</span>
                    {esAdmin && (
                      <BotonConfirmar
                        accion={quitarGuardia.bind(null, g.id, o)}
                        titulo={`¿Quitar a ${g.nombre}?`}
                        descripcion="El guardia ya no podrá fichar en este objetivo."
                        etiquetaConfirmar="Quitar guardia"
                        mensajeExito="Guardia quitado."
                        variante="ghost"
                        tamano="xs"
                        className={cn("text-muted-foreground")}
                      >
                        <UserMinus className="size-3" /> Quitar
                      </BotonConfirmar>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {esAdmin && disponibles.length > 0 && (
              <AsignarGuardia
                disponibles={disponibles}
                asignar={asignarGuardia.bind(null, o)}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {esAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Agregar punto de control</h2>
            </CardTitle>
            <CardDescription>
              Cada punto genera un QR único para imprimir y colocar en el sitio.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FormularioPunto objetivoId={o} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
