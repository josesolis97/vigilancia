"use client";

import { Loader2, Save, UserPlus } from "lucide-react";
import { startTransition, useState, type FormEvent } from "react";

import type { RolUsuario } from "@/features/auth/domain/acceso";
import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

import type { ObjetivoOpcion } from "../application/consultas";

type Falla = { ok: false; mensaje: string; errores?: Record<string, string> };

type Props<R extends { ok: true }> = {
  modo: "crear" | "editar";
  objetivos: ObjetivoOpcion[];
  inicial?: {
    email?: string;
    nombre: string;
    rol: RolUsuario;
    objetivoIds: string[];
  };
  /** Un admin no puede cambiar su propio rol. */
  rolBloqueado?: boolean;
  enviar: (datos: FormData) => Promise<R | Falla>;
  alExito: (resultado: R) => void;
};

const ROLES: { valor: RolUsuario; etiqueta: string }[] = [
  { valor: "guardia", etiqueta: "Guardia" },
  { valor: "supervisor", etiqueta: "Supervisor" },
  { valor: "admin", etiqueta: "Administrador" },
];

export function FormularioUsuario<R extends { ok: true }>({
  modo,
  objetivos,
  inicial,
  rolBloqueado = false,
  enviar,
  alExito,
}: Props<R>) {
  const [rol, setRol] = useState<RolUsuario>(inicial?.rol ?? "guardia");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);

  // onSubmit + startTransition (no <form action>): React 19 resetea los campos tras cada
  // action y se perderia lo tipeado ante un error de validacion.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    setPendiente(true);
    startTransition(async () => {
      try {
        const r = await enviar(datos);
        if (r.ok) {
          setErrores({});
          setMensaje(null);
          alExito(r);
        } else {
          setErrores(r.errores ?? {});
          setMensaje(r.mensaje);
        }
      } catch {
        setMensaje("No se pudo completar la operación. Probá de nuevo.");
      } finally {
        setPendiente(false);
      }
    });
  }

  const seleccion = new Set(inicial?.objetivoIds ?? []);

  return (
    <form onSubmit={alEnviar} className="space-y-4" noValidate>
      {modo === "crear" ? (
        <Campo
          nombre="email"
          etiqueta="Email"
          type="email"
          autoComplete="off"
          placeholder="nombre@empresa.com"
          error={errores.email}
          required
        />
      ) : (
        <div className="space-y-1">
          <p className="text-sm font-medium">Email</p>
          <p className="text-muted-foreground text-sm break-all">
            {inicial?.email}
          </p>
        </div>
      )}
      <Campo
        nombre="nombre"
        etiqueta="Nombre y apellido"
        defaultValue={inicial?.nombre}
        autoComplete="off"
        error={errores.nombre}
        required
      />
      <div className="space-y-1.5">
        <Label htmlFor="rol">Rol</Label>
        <SelectNativo
          id="rol"
          name={rolBloqueado ? undefined : "rol"}
          value={rol}
          disabled={rolBloqueado}
          onChange={(e) => setRol(e.target.value as RolUsuario)}
        >
          {ROLES.map((r) => (
            <option key={r.valor} value={r.valor}>
              {r.etiqueta}
            </option>
          ))}
        </SelectNativo>
        {rolBloqueado && (
          <>
            <input type="hidden" name="rol" value={rol} />
            <p className="text-muted-foreground text-xs">
              No podés cambiar tu propio rol. Pedile a otro administrador.
            </p>
          </>
        )}
        {errores.rol && (
          <p role="alert" className="text-peligro text-xs font-medium">
            {errores.rol}
          </p>
        )}
      </div>

      {rol === "guardia" && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Objetivos asignados</legend>
          {objetivos.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No hay objetivos activos todavía. Podés asignarlos más tarde.
            </p>
          ) : (
            <ul className="max-h-44 space-y-1 overflow-y-auto rounded-md border p-2">
              {objetivos.map((o) => (
                <li key={o.id}>
                  <label className="hover:bg-muted/60 flex min-h-9 cursor-pointer items-center gap-2.5 rounded px-2 text-sm">
                    <input
                      type="checkbox"
                      name="objetivos"
                      value={o.id}
                      defaultChecked={seleccion.has(o.id)}
                      className="accent-primary size-4"
                    />
                    {o.nombre}
                  </label>
                </li>
              ))}
            </ul>
          )}
          {errores.objetivos && (
            <p role="alert" className="text-peligro text-xs font-medium">
              {errores.objetivos}
            </p>
          )}
        </fieldset>
      )}

      {mensaje && Object.keys(errores).length === 0 && (
        <p role="alert" className="text-peligro text-sm font-medium">
          {mensaje}
        </p>
      )}

      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={pendiente}>
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : modo === "crear" ? (
            <UserPlus className="size-4" />
          ) : (
            <Save className="size-4" />
          )}
          {modo === "crear" ? "Crear usuario" : "Guardar cambios"}
        </Button>
      </div>
    </form>
  );
}
