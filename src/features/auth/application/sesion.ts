"use server";

import { redirect } from "next/navigation";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { esRolUsuario, type RolUsuario } from "../domain/acceso";

export type SesionUsuario = {
  nombre: string;
  rol: RolUsuario;
  empresaNombre: string;
  empresaId: string;
  userId: string;
  /** Operador de la plataforma (claim del hook; la autorizacion real la hace la base). */
  plataforma: boolean;
};

/** Datos para el chrome (sidebar/menu de usuario). RLS limita a la propia empresa. */
export async function obtenerSesion(): Promise<SesionUsuario | null> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const rol = data?.claims?.rol;
  const id = data?.claims?.sub;
  if (!esRolUsuario(rol) || !id) return null;
  const [perfil, empresa] = await Promise.all([
    supabase.from("perfil").select("nombre").eq("id", id).maybeSingle(),
    supabase.from("empresa").select("nombre").maybeSingle(),
  ]);
  return {
    nombre: (perfil.data?.nombre as string | undefined) ?? "Usuario",
    rol,
    empresaNombre: (empresa.data?.nombre as string | undefined) ?? "Vigilancia",
    empresaId: (data?.claims?.empresa_id as string | undefined) ?? "",
    userId: id,
    plataforma: data?.claims?.plataforma === true,
  };
}

export async function cerrarSesion() {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
