"use client";

import { Loader2, Save } from "lucide-react";
import { startTransition, useState, type FormEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";
import { Textarea } from "@/shared/ui/textarea";
import { fechaHoraLocal } from "@/shared/tiempo/rango";

import type { ResultadoCorreccion } from "../application/corregir";
import { MOTIVO_MAX, type TipoFichaje } from "../domain/panel";

type Props = {
  tipoActual: TipoFichaje;
  /** Instante vigente (ISO). */
  instanteActual: string;
  tz: string;
  /** Server action: el id de la correccion lo genera este formulario (reintento idempotente). */
  enviar: (
    datos: FormData,
    correccionId: string,
  ) => Promise<ResultadoCorreccion>;
  alExito: () => void;
};

const Error = ({ texto }: { texto?: string }) =>
  texto ? (
    <p role="alert" className="text-peligro text-xs font-medium">
      {texto}
    </p>
  ) : null;

export function FormularioCorreccionFichaje({
  tipoActual,
  instanteActual,
  tz,
  enviar,
  alExito,
}: Props) {
  const inicial = fechaHoraLocal(instanteActual, tz);
  // Un id por apertura del dialogo: reintentar tras un fallo de red no duplica la correccion.
  const [correccionId] = useState(() => crypto.randomUUID());
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);

  // onSubmit + startTransition (no <form action>): React 19 resetea los campos tras cada action.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    setPendiente(true);
    startTransition(async () => {
      try {
        const r = await enviar(datos, correccionId);
        if (r.ok) {
          setErrores({});
          setMensaje(null);
          alExito();
        } else {
          setErrores(r.errores ?? {});
          setMensaje(r.mensaje);
        }
      } catch {
        setMensaje("No se pudo guardar la corrección. Probá de nuevo.");
      } finally {
        setPendiente(false);
      }
    });
  }

  const hayErroresDeCampo = ["tipo", "fecha", "hora", "motivo"].some(
    (c) => errores[c],
  );
  const general = errores.general ?? (hayErroresDeCampo ? null : mensaje);

  return (
    <form onSubmit={alEnviar} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="tipo">Tipo</Label>
        <SelectNativo id="tipo" name="tipo" defaultValue={tipoActual}>
          <option value="ingreso">Ingreso</option>
          <option value="egreso">Egreso</option>
        </SelectNativo>
        <Error texto={errores.tipo} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          nombre="fecha"
          etiqueta="Fecha"
          type="date"
          defaultValue={inicial.fecha}
          error={errores.fecha}
          required
        />
        <Campo
          nombre="hora"
          etiqueta="Hora"
          type="time"
          defaultValue={inicial.hora}
          error={errores.hora}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="motivo">
          Motivo de la corrección
          <span aria-hidden="true" className="text-peligro">
            *
          </span>
        </Label>
        <Textarea
          id="motivo"
          name="motivo"
          rows={3}
          maxLength={MOTIVO_MAX}
          required
          aria-invalid={errores.motivo ? true : undefined}
          placeholder="Ej.: el guardia fichó sin señal y el horario quedó mal"
        />
        <Error texto={errores.motivo} />
      </div>
      <p className="text-muted-foreground text-xs">
        El valor original no se modifica: queda en el historial junto con esta
        corrección y el motivo.
      </p>
      {general && (
        <p role="alert" className="text-peligro text-sm font-medium">
          {general}
        </p>
      )}
      <div className="flex justify-end pt-1">
        <Button type="submit" disabled={pendiente}>
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          Guardar corrección
        </Button>
      </div>
    </form>
  );
}
