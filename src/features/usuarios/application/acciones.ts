"use server";

import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { rutaInicial } from "@/features/auth/domain/acceso";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/shared/supabase/entorno";
import { crearClienteServicio } from "@/shared/supabase/servicio";
import { crearClienteServidor } from "@/shared/supabase/servidor";

import { cambiarClavePropia } from "./cambiar-clave";
import {
  cambiarEstadoUsuario,
  crearUsuario,
  editarUsuario,
  restablecerClaveUsuario,
  type Fallo,
} from "./servicio-usuarios";

/**
 * Server actions de usuarios: envoltorios finos. Toda la autorizacion (admin activo, empresa de
 * las claims) vive en servicio-usuarios.ts. Los argumentos nunca incluyen empresa_id.
 */

export type RespuestaCrear =
  { ok: true; id: string; email: string; claveTemporal: string } | Fallo;
export type RespuestaSimple = { ok: true } | Fallo;
export type RespuestaClave = { ok: true; claveTemporal: string } | Fallo;

async function contexto() {
  return {
    sesion: await crearClienteServidor(),
    servicio: crearClienteServicio(),
  };
}

const textos = (datos: FormData, campo: string) =>
  datos.getAll(campo).filter((v): v is string => typeof v === "string");

const texto = (datos: FormData, campo: string) => {
  const v = datos.get(campo);
  return typeof v === "string" ? v : undefined;
};

export async function crearUsuarioAccion(
  datos: FormData,
): Promise<RespuestaCrear> {
  const r = await crearUsuario(await contexto(), {
    email: texto(datos, "email"),
    nombre: texto(datos, "nombre"),
    rol: texto(datos, "rol"),
    objetivos: textos(datos, "objetivos"),
  });
  if (r.ok) revalidatePath("/panel/usuarios");
  return r;
}

export async function editarUsuarioAccion(
  id: string,
  datos: FormData,
): Promise<RespuestaSimple> {
  const r = await editarUsuario(await contexto(), id, {
    nombre: texto(datos, "nombre"),
    rol: texto(datos, "rol"),
    objetivos: textos(datos, "objetivos"),
  });
  if (r.ok) revalidatePath("/panel/usuarios");
  return r;
}

export async function cambiarEstadoUsuarioAccion(
  id: string,
  activo: boolean,
): Promise<RespuestaSimple> {
  const r = await cambiarEstadoUsuario(await contexto(), id, activo);
  if (r.ok) revalidatePath("/panel/usuarios");
  return r;
}

export async function restablecerClaveAccion(
  id: string,
): Promise<RespuestaClave> {
  const r = await restablecerClaveUsuario(await contexto(), id);
  if (r.ok) revalidatePath("/panel/usuarios");
  return r;
}

export type EstadoCambioClave = {
  errores: Record<string, string>;
  mensaje: string | null;
};

/** Cambio de clave propio (cualquier rol). Si sale bien, redirige a la pantalla inicial. */
export async function cambiarClaveAccion(
  _previo: EstadoCambioClave,
  datos: FormData,
): Promise<EstadoCambioClave> {
  const r = await cambiarClavePropia(
    {
      ...(await contexto()),
      verificarClave: async (email, clave) => {
        const cliente = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error } = await cliente.auth.signInWithPassword({
          email,
          password: clave,
        });
        return error === null;
      },
    },
    {
      actual: texto(datos, "actual"),
      nueva: texto(datos, "nueva"),
      confirmacion: texto(datos, "confirmacion"),
    },
  );
  if (!r.ok) return { errores: r.errores ?? {}, mensaje: r.mensaje };
  redirect(r.rol ? rutaInicial(r.rol) : "/login");
}
