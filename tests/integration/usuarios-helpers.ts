import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  API_ANON_KEY,
  API_URL,
  clienteServicio,
  sqlAdmin,
  type Rol,
} from "./helpers";

// Utilidades para tests de usuarios: empresas y usuarios descartables, con limpieza que
// esquiva los triggers (ultimo admin, inmutabilidad) via session_replication_role = replica.

const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

export type UsuarioTemporal = {
  id: string;
  email: string;
  password: string;
  empresaId: string;
  rol: Rol;
};

const usuarios: string[] = [];
const empresas: string[] = [];

export async function crearEmpresaTemporal(): Promise<string> {
  const id = randomUUID();
  const { error } = await clienteServicio()
    .from("empresa")
    .insert({ id, nombre: `Empresa Temp ${id.slice(0, 6)}` });
  if (error) throw new Error(error.message);
  empresas.push(id);
  return id;
}

export async function crearUsuarioTemporal(p: {
  empresaId: string;
  rol: Rol;
  activo?: boolean;
  debeCambiarClave?: boolean;
  nombre?: string;
}): Promise<UsuarioTemporal> {
  const servicio = clienteServicio();
  const email = `tmp.${randomUUID()}@test.local`;
  const password = "password123";
  const { data, error } = await servicio.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(error?.message);
  usuarios.push(data.user.id);
  const { error: e2 } = await servicio.from("perfil").insert({
    id: data.user.id,
    empresa_id: p.empresaId,
    rol: p.rol,
    nombre: p.nombre ?? `Temporal ${p.rol}`,
    activo: p.activo ?? true,
    debe_cambiar_clave: p.debeCambiarClave ?? false,
  });
  if (e2) throw new Error(e2.message);
  return {
    id: data.user.id,
    email,
    password,
    empresaId: p.empresaId,
    rol: p.rol,
  };
}

export async function clienteDe(
  u: Pick<UsuarioTemporal, "email" | "password">,
): Promise<SupabaseClient> {
  const cliente = createClient(API_URL, API_ANON_KEY, opciones);
  const { error } = await cliente.auth.signInWithPassword({
    email: u.email,
    password: u.password,
  });
  if (error) throw new Error(`login ${u.email}: ${error.message}`);
  return cliente;
}

/** Registra ids creados por fuera (p. ej. por las acciones) para limpiarlos al final. */
export function registrarUsuario(id: string) {
  usuarios.push(id);
}

export function registrarEmpresa(id: string) {
  empresas.push(id);
}

export function purgarTemporales() {
  if (usuarios.length === 0 && empresas.length === 0) return;
  const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",") || "null";
  const u = lista(usuarios);
  const e = lista(empresas);
  sqlAdmin(`
    delete from public.asignacion_objetivo where guardia_id in (${u}) or empresa_id in (${e});
    delete from public.objetivo where empresa_id in (${e});
    delete from public.perfil where id in (${u}) or empresa_id in (${e});
    delete from auth.identities where user_id in (${u});
    delete from auth.refresh_tokens where user_id in (${u});
    delete from auth.sessions where user_id in (${u});
    delete from auth.users where id in (${u});
    delete from public.empresa where id in (${e});
  `);
  usuarios.length = 0;
  empresas.length = 0;
}
