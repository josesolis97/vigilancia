import { execFileSync } from "node:child_process";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Defaults publicos de Supabase local (no son secretos); se pueden sobreescribir por entorno.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

/** URL base de la API local (Supabase), p. ej. para leer URLs publicas de Storage. */
export const API_URL = URL;
export const API_ANON_KEY = ANON_KEY;
export const API_SERVICE_KEY = SERVICE_KEY;

export const EMPRESA_X = "11111111-1111-1111-1111-111111111111";
export const EMPRESA_Y = "22222222-2222-2222-2222-222222222222";
export const PASSWORD = "password123";

export type Rol = "guardia" | "supervisor" | "admin";
export type ClaveUsuario = `${Rol}_${"x" | "y"}`;

// Debe coincidir con supabase/seed.sql
export const USUARIOS: Record<
  ClaveUsuario,
  { id: string; email: string; rol: Rol; empresaId: string }
> = {
  guardia_x: {
    id: "aaaaaaaa-0000-0000-0000-000000000001",
    email: "guardia.x@test.local",
    rol: "guardia",
    empresaId: EMPRESA_X,
  },
  supervisor_x: {
    id: "aaaaaaaa-0000-0000-0000-000000000002",
    email: "supervisor.x@test.local",
    rol: "supervisor",
    empresaId: EMPRESA_X,
  },
  admin_x: {
    id: "aaaaaaaa-0000-0000-0000-000000000003",
    email: "admin.x@test.local",
    rol: "admin",
    empresaId: EMPRESA_X,
  },
  guardia_y: {
    id: "aaaaaaaa-0000-0000-0000-000000000004",
    email: "guardia.y@test.local",
    rol: "guardia",
    empresaId: EMPRESA_Y,
  },
  supervisor_y: {
    id: "aaaaaaaa-0000-0000-0000-000000000005",
    email: "supervisor.y@test.local",
    rol: "supervisor",
    empresaId: EMPRESA_Y,
  },
  admin_y: {
    id: "aaaaaaaa-0000-0000-0000-000000000006",
    email: "admin.y@test.local",
    rol: "admin",
    empresaId: EMPRESA_Y,
  },
};

const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

/** Cliente con service_role (bypassa RLS): solo para preparar/verificar datos. */
export function clienteServicio(): SupabaseClient {
  return createClient(URL, SERVICE_KEY, opciones);
}

/** Cliente autenticado como el usuario sembrado indicado (JWT con claims del hook). */
export async function clientePorUsuario(
  clave: ClaveUsuario,
): Promise<SupabaseClient> {
  const cliente = createClient(URL, ANON_KEY, opciones);
  const { error } = await cliente.auth.signInWithPassword({
    email: USUARIOS[clave].email,
    password: PASSWORD,
  });
  if (error) throw new Error(`login ${clave}: ${error.message}`);
  return cliente;
}

/**
 * Ejecuta SQL como superusuario en el contenedor de Postgres local (WSL/Docker).
 * Solo para limpiar hechos inmutables (fichaje, ...): con session_replication_role =
 * replica los triggers bloquear_mutacion() no disparan. Nunca bypassable por la API.
 * Sobreescribible con PSQL_CMD (JSON array: ["cmd", "arg", ...]).
 */
function comandoPsql(): string[] {
  return process.env.PSQL_CMD
    ? JSON.parse(process.env.PSQL_CMD)
    : [
        "wsl.exe",
        "-d",
        "Ubuntu",
        "-e",
        "docker",
        "exec",
        "-i",
        "supabase_db_vigilancia",
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-q",
      ];
}

export function sqlAdmin(sql: string): void {
  const [cmd, ...args] = comandoPsql();
  execFileSync(cmd, args, {
    input: `set session_replication_role = replica;\n${sql}`,
    stdio: ["pipe", "ignore", "pipe"],
  });
}

/** Ejecuta una consulta como superusuario y devuelve su salida (sin cabeceras, recortada). */
export function sqlConsulta(sql: string): string {
  const [cmd, ...args] = comandoPsql();
  return execFileSync(cmd, [...args, "-t", "-A"], {
    input: sql,
    stdio: ["pipe", "pipe", "pipe"],
  })
    .toString()
    .replace(/\0/g, "")
    .trim();
}

export const CLAVES = Object.keys(USUARIOS) as ClaveUsuario[];
