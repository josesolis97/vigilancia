"use client";

import { Info, Loader2, Save } from "lucide-react";
import {
  startTransition,
  useActionState,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

import type { EstadoPlan } from "../application/acciones";

export type ValoresPlan = {
  nombre: string;
  frecuencia: "cada_n_horas" | "horarios_fijos";
  cada_n_horas: string;
  hora_inicio: string;
  hora_fin: string;
  horarios: string;
  ventana_min: string;
  tolerancia_min: string;
  orden_obligatorio: boolean;
};

const VALORES_NUEVO: ValoresPlan = {
  nombre: "",
  frecuencia: "cada_n_horas",
  cada_n_horas: "2",
  hora_inicio: "08:00",
  hora_fin: "",
  horarios: "",
  ventana_min: "30",
  tolerancia_min: "5",
  orden_obligatorio: false,
};

type Props = {
  /** Server action (crearPlan, o actualizarPlan ya enlazada al plan). */
  accion: (previo: EstadoPlan, datos: FormData) => Promise<EstadoPlan>;
  etiquetaGuardar: string;
  valores?: ValoresPlan;
  /** Solo al crear: objetivos entre los que elegir. */
  objetivos?: { id: string; nombre: string }[];
  /** Avisa que editar no altera las ejecuciones ya generadas. */
  avisoSnapshot?: boolean;
};

const inicial: EstadoPlan = { errores: {}, mensaje: null, ok: false };

export function FormularioPlan({
  accion,
  etiquetaGuardar,
  valores = VALORES_NUEVO,
  objetivos,
  avisoSnapshot = false,
}: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, inicial);
  const [frecuencia, setFrecuencia] = useState(valores.frecuencia);
  const e = estado.errores;

  useEffect(() => {
    if (estado.ok) toast.success("Plan guardado.");
    else if (estado.mensaje) toast.error(estado.mensaje);
  }, [estado]);

  // onSubmit en vez de action: con action, React 19 resetea los campos tras cada envio
  // y se perderia lo escrito cuando el servidor devuelve un error de validacion.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    startTransition(() => enviar(datos));
  }

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <Campo
        nombre="nombre"
        etiqueta="Nombre"
        defaultValue={valores.nombre}
        error={e.nombre}
        placeholder="Ej.: Ronda perimetral"
        required
      />

      {objetivos && (
        <div className="space-y-1.5">
          <Label htmlFor="objetivo_id">
            Objetivo
            <span aria-hidden="true" className="text-peligro">
              *
            </span>
          </Label>
          <SelectNativo
            id="objetivo_id"
            name="objetivo_id"
            required
            defaultValue=""
            aria-invalid={e.objetivo_id ? true : undefined}
          >
            <option value="" disabled>
              Elegí un objetivo
            </option>
            {objetivos.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </SelectNativo>
          {e.objetivo_id && (
            <p role="alert" className="text-peligro text-xs font-medium">
              {e.objetivo_id}
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="frecuencia">Frecuencia</Label>
        <SelectNativo
          id="frecuencia"
          name="frecuencia"
          value={frecuencia}
          onChange={(ev) => setFrecuencia(ev.target.value as typeof frecuencia)}
        >
          <option value="cada_n_horas">Cada cierta cantidad de horas</option>
          <option value="horarios_fijos">En horarios fijos</option>
        </SelectNativo>
      </div>

      {frecuencia === "cada_n_horas" ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo
            nombre="cada_n_horas"
            etiqueta="Repetir cada (h)"
            type="number"
            min={1}
            max={24}
            defaultValue={valores.cada_n_horas}
            error={e.cada_n_horas}
            required
          />
          <Campo
            nombre="hora_inicio"
            etiqueta="Hora de inicio"
            type="time"
            defaultValue={valores.hora_inicio}
            error={e.hora_inicio}
            required
          />
          <Campo
            nombre="hora_fin"
            etiqueta="Hora de fin (opcional)"
            type="time"
            defaultValue={valores.hora_fin}
            error={e.hora_fin}
            ayuda="Vacío = las 24 h."
          />
        </div>
      ) : (
        <Campo
          nombre="horarios"
          etiqueta="Horarios fijos"
          defaultValue={valores.horarios}
          error={e.horarios}
          placeholder="22:00, 02:00"
          ayuda="Separados por coma o espacio, formato 24 h."
          required
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          nombre="ventana_min"
          etiqueta="Duración de la ventana (min)"
          type="number"
          min={1}
          inputMode="numeric"
          defaultValue={valores.ventana_min}
          error={e.ventana_min}
          ayuda="Tiempo disponible para completar la ronda."
          required
        />
        <Campo
          nombre="tolerancia_min"
          etiqueta="Tolerancia (min)"
          type="number"
          min={0}
          inputMode="numeric"
          defaultValue={valores.tolerancia_min}
          error={e.tolerancia_min}
          ayuda="Minutos extra antes de darla por vencida."
        />
      </div>

      <div className="flex items-start gap-3">
        <input
          id="orden_obligatorio"
          name="orden_obligatorio"
          type="checkbox"
          defaultChecked={valores.orden_obligatorio}
          className="accent-primary mt-0.5 size-4"
        />
        <div className="space-y-0.5">
          <Label htmlFor="orden_obligatorio">Orden obligatorio</Label>
          <p className="text-muted-foreground text-xs">
            Los puntos deben escanearse en el orden de la lista.
          </p>
        </div>
      </div>

      {avisoSnapshot && (
        <p className="bg-info-suave text-info flex gap-2 rounded-lg px-3 py-2 text-xs">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Los cambios aplican a las rondas que se generen desde ahora; las ya
          generadas conservan la configuración con la que se crearon.
        </p>
      )}

      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={pendiente}>
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          {etiquetaGuardar}
        </Button>
      </div>
    </form>
  );
}
