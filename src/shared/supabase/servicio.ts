import { createClient } from "@supabase/supabase-js";

import { SUPABASE_URL } from "./entorno";

/**
 * Cliente con service_role (bypassa RLS). SOLO servidor: cron y tareas del sistema
 * que no actuan en nombre de un usuario. Nunca importarlo desde codigo de cliente.
 */
export function crearClienteServicio() {
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clave) throw new Error("SUPABASE_SERVICE_ROLE_KEY no configurada");
  return createClient(SUPABASE_URL, clave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
