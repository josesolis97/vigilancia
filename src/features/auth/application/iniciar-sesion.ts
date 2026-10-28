"use server";

import { redirect } from "next/navigation";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { esRolUsuario, rutaInicial } from "../domain/acceso";

export type EstadoLogin = { error: string | null };

export async function iniciarSesion(
  _previo: EstadoLogin,
  datos: FormData,
): Promise<EstadoLogin> {
  const email = String(datos.get("email") ?? "").trim();
  const password = String(datos.get("password") ?? "");
  if (!email || !password) {
    return { error: "Ingresa email y contrasena." };
  }

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: "Credenciales invalidas." };
  }

  const { data } = await supabase.auth.getClaims();
  const rol = data?.claims?.rol;
  if (!esRolUsuario(rol)) {
    await supabase.auth.signOut();
    return { error: "Usuario sin perfil activo." };
  }
  redirect(rutaInicial(rol, data?.claims?.debe_cambiar_clave === true));
}
