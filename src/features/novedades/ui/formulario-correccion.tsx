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
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";
import { Textarea } from "@/shared/ui/textarea";

import type { EstadoCorreccion } from "../application/acciones";

type TipoOpcion = { id: string; nombre: string; activo: boolean };

type Props = {
  /** Server action ya enlazada a la novedad a corregir. */
  accion: (
    previo: EstadoCorreccion,
    datos: FormData,
  ) => Promise<EstadoCorreccion>;
  tipos: TipoOpcion[];
  tipoActualId: string;
  textoActual: string;
  alExito?: () => void;
};

const inicial: EstadoCorreccion = { errores: {}, mensaje: null, ok: false };

export function FormularioCorreccion({
  accion,
  tipos,
  tipoActualId,
  textoActual,
  alExito,
}: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, inicial);
  const e = estado.errores;
  // Un tipo desactivado solo se ofrece si es el de la novedad (corregir solo el texto).
  const opciones = tipos.filter((t) => t.activo || t.id === tipoActualId);

  useEffect(() => {
    if (estado.ok) {
      toast.success("Corrección guardada.");
      alExito?.();
    } else if (estado.mensaje) {
      toast.error(estado.mensaje);
    }
    // alExito es estable (setState del dialogo): solo se reacciona al estado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  // onSubmit en vez de action: con action React 19 resetea los campos tras cada envio.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    startTransition(() => enviar(datos));
  }

  return (
    <form onSubmit={alEnviar} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="tipo">Tipo de novedad</Label>
        <SelectNativo
          id="tipo"
          name="tipo"
          defaultValue={tipoActualId}
          required
        >
          {opciones.map((t) => (
            <option key={t.id} value={t.id}>
              {t.activo ? t.nombre : `${t.nombre} (desactivado)`}
            </option>
          ))}
        </SelectNativo>
        {e.tipo && (
          <p role="alert" className="text-peligro text-xs font-medium">
            {e.tipo}
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="texto">Texto corregido</Label>
        <Textarea
          id="texto"
          name="texto"
          defaultValue={textoActual}
          rows={6}
          required
          aria-invalid={e.texto ? true : undefined}
        />
        {e.texto && (
          <p role="alert" className="text-peligro text-xs font-medium">
            {e.texto}
          </p>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        La novedad original no se modifica: se agrega una corrección vinculada y
        ambas quedan en el historial.
      </p>
      <div className="flex justify-end">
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
