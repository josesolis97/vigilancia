import { CalendarClock } from "lucide-react";

import { BotonAccion } from "@/shared/ui/boton-accion";
import { BotonConfirmar } from "@/shared/ui/boton-confirmar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";
import { StatusBadge } from "@/shared/ui/status-badge";
import { formatearFechaHora } from "@/shared/tiempo/formato";

import {
  actualizarPlan,
  cambiarActivoPlan,
  guardarPuntosPlan,
} from "../application/acciones";
import type { DetallePlanDatos } from "../application/consultas";
import { describirFrecuencia } from "../domain/plan";
import { EditorPuntos } from "./editor-puntos";
import { FormularioPlan, type ValoresPlan } from "./formulario-plan";

const hhmm = (t: string | null) => (t ?? "").slice(0, 5);

function valoresDe(p: DetallePlanDatos["plan"]): ValoresPlan {
  return {
    nombre: p.nombre,
    frecuencia: p.frecuencia,
    cada_n_horas: String(p.cada_n_horas ?? 2),
    hora_inicio: hhmm(p.hora_inicio) || "08:00",
    hora_fin: hhmm(p.hora_fin),
    horarios: (p.horarios ?? []).map(hhmm).join(", "),
    ventana_min: String(p.ventana_min),
    tolerancia_min: String(p.tolerancia_min),
    orden_obligatorio: p.ordenObligatorio,
  };
}

export function DetallePlan({
  plan,
  puntos,
  disponibles,
  proximas,
}: DetallePlanDatos) {
  return (
    <>
      <PageHeader
        titulo={plan.nombre}
        descripcion={`${plan.objetivoNombre} · ${describirFrecuencia(plan)}`}
        acciones={
          <>
            <StatusBadge tono={plan.activo ? "ok" : "neutro"}>
              {plan.activo ? "Activo" : "Inactivo"}
            </StatusBadge>
            {plan.activo ? (
              <BotonConfirmar
                accion={cambiarActivoPlan.bind(null, plan.id, false)}
                titulo="¿Desactivar este plan?"
                descripcion="Dejan de generarse nuevas rondas. Las ya generadas y su historial se conservan. Podés reactivarlo cuando quieras."
                etiquetaConfirmar="Desactivar plan"
                mensajeExito="Plan desactivado."
              >
                Desactivar plan
              </BotonConfirmar>
            ) : (
              <BotonAccion
                accion={cambiarActivoPlan.bind(null, plan.id, true)}
                mensajeExito="Plan reactivado."
              >
                Reactivar plan
              </BotonAccion>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Configuración</h2>
            </CardTitle>
            <CardDescription>
              Frecuencia, ventana y reglas de la ronda.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FormularioPlan
              accion={actualizarPlan.bind(null, plan.id)}
              etiquetaGuardar="Guardar cambios"
              valores={valoresDe(plan)}
              avisoSnapshot
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Puntos de la ronda</h2>
              </CardTitle>
              <CardDescription>
                El orden de la lista es el recorrido
                {plan.ordenObligatorio
                  ? " y es obligatorio al escanear."
                  : " sugerido; el escaneo puede ser en cualquier orden."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EditorPuntos
                seleccionados={puntos}
                disponibles={disponibles}
                guardar={guardarPuntosPlan.bind(null, plan.id)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Próximas ejecuciones</h2>
              </CardTitle>
              <CardDescription>
                Se calculan con la configuración actual del plan.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {proximas.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {plan.activo
                    ? "No hay ejecuciones en las próximas 48 horas."
                    : "El plan está inactivo: no se generan rondas."}
                </p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {proximas.map((iso) => (
                    <li
                      key={iso}
                      className="bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs"
                    >
                      <CalendarClock className="size-3.5" aria-hidden="true" />
                      {formatearFechaHora(iso)}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
