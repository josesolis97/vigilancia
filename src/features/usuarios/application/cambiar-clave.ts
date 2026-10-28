import type { SupabaseClient } from "@supabase/supabase-js";

import { esRolUsuario, type RolUsuario } from "@/features/auth/domain/acceso";

import { validarCambioDeClave, type CambioDeClave } from "../domain/clave";
import type { Fallo } from "./servicio-usuarios";

/**
 * Cambio de clave PROPIO (cualquier rol). Verifica la clave actual con un cliente aparte (no toca
 * la sesion), cambia la clave con la sesion del usuario y recien entonces limpia la marca
 * `debe_cambiar_clave` con service_role (el usuario no puede limpiarla por su cuenta). Despues
 * refresca el token para que las claims ya no declaren el cambio pendiente.
 */

export type ContextoCambioClave = {
  sesion: SupabaseClient;
  servicio: SupabaseClient;
  /** true si email + clave son validos (cliente de verificacion independiente de la sesion). */
  verificarClave: (email: string, clave: string) => Promise<boolean>;
};

export async function cambiarClavePropia(
  ctx: ContextoCambioClave,
  crudo: CambioDeClave,
): Promise<{ ok: true; rol: RolUsuario | null } | Fallo> {
  const v = validarCambioDeClave(crudo);
  if (!v.ok) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: v.errores,
    };
  }

  const { data: claims } = await ctx.sesion.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (typeof userId !== "string") {
    return { ok: false, mensaje: "Tu sesión expiró. Volvé a ingresar." };
  }
  const { data: usuario } = await ctx.sesion.auth.getUser();
  const email = usuario.user?.email;
  if (!email || usuario.user?.id !== userId) {
    return { ok: false, mensaje: "Tu sesión expiró. Volvé a ingresar." };
  }

  if (!(await ctx.verificarClave(email, v.valor.actual))) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: { actual: "La contraseña actual no es correcta." },
    };
  }

  const { error } = await ctx.sesion.auth.updateUser({
    password: v.valor.nueva,
  });
  if (error) {
    return {
      ok: false,
      mensaje: "No se pudo cambiar la contraseña. Probá con otra.",
      errores: { nueva: "No se aceptó esa contraseña. Probá con otra." },
    };
  }

  const { error: errorMarca } = await ctx.servicio
    .from("perfil")
    .update({ debe_cambiar_clave: false })
    .eq("id", userId);
  if (errorMarca) {
    return {
      ok: false,
      mensaje:
        "La contraseña cambió, pero no pudimos actualizar tu cuenta. Volvé a ingresar.",
    };
  }

  const { data: refrescada } = await ctx.sesion.auth.refreshSession();
  const rol = refrescada.session
    ? (await ctx.sesion.auth.getClaims()).data?.claims?.rol
    : undefined;
  return { ok: true, rol: esRolUsuario(rol) ? rol : null };
}
