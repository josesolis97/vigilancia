import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./entorno";

/** Cliente Supabase para Server Components / Server Actions (sesion por cookies). */
export async function crearClienteServidor() {
  const almacen = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          lista.forEach(({ name, value, options }) =>
            almacen.set(name, value, options),
          );
        } catch {
          // Llamado desde un Server Component: el proxy refresca la sesion.
        }
      },
    },
  });
}
