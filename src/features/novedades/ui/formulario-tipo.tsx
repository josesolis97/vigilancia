"use client";

import { Loader2, Save } from "lucide-react";
import {
  startTransition,
  useActionState,
  useEffect,
  type FormEvent,
} from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

import type { EstadoTipo } from "../application/acciones-tipos";
import {
  ETIQUETA_GRAVEDAD,
  GRAVEDADES,
  type Gravedad,
} from "../domain/tipo-novedad";

export type ValoresTipo = {
  nombre: string;
  gravedad: Gravedad | "";
  requiere_foto: boolean;
};

const VALORES_NUEVO: ValoresTipo = {
  nombre: "",
  gravedad: "",
  requiere_foto: false,
};

type Props = {
  /** Server action (crearTipo, o actualizarTipo ya enlazada al tipo). */
  accion: (previo: EstadoTipo, datos: FormData) => Promise<EstadoTipo>;
  etiquetaGuardar: string;
  valores?: ValoresTipo;
  /** Se llama cuando el servidor confirma el guardado (p. ej. cerrar el dialogo). */
  alExito?: () => void;
};

const inicial: EstadoTipo = { errores: {}, mensaje: null, ok: false };

export function FormularioTipo({
  accion,
  etiquetaGuardar,
  valores = VALORES_NUEVO,
  alExito,
}: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, inicial);
  const e = estado.errores;

  useEffect(() => {
    if (estado.ok) {
      toast.success("Tipo guardado.");
      alExito?.();
    } else if (estado.mensaje) {
      toast.error(estado.mensaje);
    }
    // alExito es estable por contrato (setState del dialogo); solo reaccionamos al estado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        placeholder="Ej.: Portón abierto"
        maxLength={80}
        required
      />

      <div className="space-y-1.5">
        <Label htmlFor="gravedad">
          Gravedad
          <span aria-hidden="true" className="text-peligro">
            *
          </span>
        </Label>
        <SelectNativo
          id="gravedad"
          name="gravedad"
          required
          defaultValue={valores.gravedad}
          aria-invalid={e.gravedad ? true : undefined}
        >
          <option value="" disabled>
            Elegí una gravedad
          </option>
          {GRAVEDADES.map((g) => (
            <option key={g} value={g}>
              {ETIQUETA_GRAVEDAD[g]}
            </option>
          ))}
        </SelectNativo>
        {e.gravedad && (
          <p role="alert" className="text-peligro text-xs font-medium">
            {e.gravedad}
          </p>
        )}
      </div>

      <div className="flex items-start gap-3">
        <input
          id="requiere_foto"
          name="requiere_foto"
          type="checkbox"
          defaultChecked={valores.requiere_foto}
          className="accent-primary mt-0.5 size-4"
        />
        <div className="space-y-0.5">
          <Label htmlFor="requiere_foto">Exigir foto</Label>
          <p className="text-muted-foreground text-xs">
            El guardia no podrá registrar este tipo de novedad sin adjuntar al
            menos una foto.
          </p>
        </div>
      </div>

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
