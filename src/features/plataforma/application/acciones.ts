"use server";

import { revalidatePath } from "next/cache";

import type { Fallo } from "@/features/usuarios/application/servicio-usuarios";
import { crearClienteServicio } from "@/shared/supabase/servicio";
import { crearClienteServidor } from "@/shared/supabase/servidor";

import { crearEmpresa } from "./servicio-plataforma";

/** Server actions del panel de plataforma: envoltorios finos (la autorizacion vive abajo). */

export type RespuestaCrearEmpresa =
  { ok: true; empresaId: string; email: string; claveTemporal: string } | Fallo;
export type RespuestaSimple = { ok: true } | Fallo;

const texto = (datos: FormData, campo: string) => {
  const v = datos.get(campo);
  return typeof v === "string" ? v : undefined;
};

export async function crearEmpresaAccion(
  datos: FormData,
): Promise<RespuestaCrearEmpresa> {
  const r = await crearEmpresa(
    { sesion: await crearClienteServidor(), servicio: crearClienteServicio() },
    {
      nombre: texto(datos, "nombre"),
      adminNombre: texto(datos, "adminNombre"),
      adminEmail: texto(datos, "adminEmail"),
    },
  );
  if (r.ok) revalidatePath("/panel/plataforma");
  return r;
}

/** Suspender o reactivar: la RPC verifica al operador y que no sea su propia empresa. */
export async function cambiarEstadoEmpresaAccion(
  empresaId: string,
  activa: boolean,
): Promise<RespuestaSimple> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_estado_empresa", {
    p_empresa_id: empresaId,
    p_activa: activa,
  });
  if (error) {
    if (error.hint === "empresa_propia") {
      return { ok: false, mensaje: "No podés suspender tu propia empresa." };
    }
    if (error.code === "42501") {
      return {
        ok: false,
        mensaje: "Solo el operador de la plataforma puede gestionar empresas.",
      };
    }
    return {
      ok: false,
      mensaje: "No se pudo completar la operación. Probá de nuevo.",
    };
  }
  revalidatePath("/panel/plataforma");
  return { ok: true };
}
