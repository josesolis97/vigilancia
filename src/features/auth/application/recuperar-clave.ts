"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { validarClaveNueva } from "@/features/usuarios/domain/clave";
import {
  APP_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from "@/shared/supabase/entorno";
import { crearClienteServicio } from "@/shared/supabase/servicio";
import { crearClienteServidor } from "@/shared/supabase/servidor";

import { esRolUsuario, rutaInicial } from "../domain/acceso";
import {
  esSesionDeRecuperacion,
  normalizarEmail,
} from "../domain/recuperacion";

export type EstadoSolicitud = {
  enviado: boolean;
  error: string | null;
};

/**
 * Pide a GoTrue el mail de recuperacion. La respuesta es la misma exista o no la cuenta,
 * para no revelar que emails estan registrados. El mail (plantilla propia) lleva un enlace a
 * /auth/confirmar con token_hash, que funciona aunque se abra en otro navegador o dispositivo.
 */
export async function solicitarRecuperacion(
  _previo: EstadoSolicitud,
  datos: FormData,
): Promise<EstadoSolicitud> {
  const email = normalizarEmail(datos.get("email"));
  if (!email) return { enviado: false, error: "Ingresá un email válido." };

  // Cliente sin cookies ni PKCE: el enlace no depende del navegador que lo pidio.
  const cliente = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      flowType: "implicit",
    },
  });
  const { error } = await cliente.auth.resetPasswordForEmail(email, {
    redirectTo: `${APP_URL}/restablecer-clave`,
  });
  if (error?.status === 429) {
    return {
      enviado: false,
      error:
        "Se pidieron demasiados mails. Esperá unos minutos y probá de nuevo.",
    };
  }
  if (error) console.error("[recuperar-clave] resetPasswordForEmail", error);
  return { enviado: true, error: null };
}

export type EstadoClaveNueva = {
  errores: Record<string, string>;
  mensaje: string | null;
};

/** Guarda la clave nueva con la sesion abierta por el enlace del mail. */
export async function guardarClaveNueva(
  _previo: EstadoClaveNueva,
  datos: FormData,
): Promise<EstadoClaveNueva> {
  const texto = (campo: string) => {
    const v = datos.get(campo);
    return typeof v === "string" ? v : undefined;
  };
  const v = validarClaveNueva({
    nueva: texto("nueva"),
    confirmacion: texto("confirmacion"),
  });
  if (!v.ok) {
    return { errores: v.errores, mensaje: "Revisá los datos del formulario." };
  }

  const sesion = await crearClienteServidor();
  const { data } = await sesion.auth.getClaims();
  const claims = data?.claims;
  const userId = claims?.sub;
  if (
    typeof userId !== "string" ||
    !esSesionDeRecuperacion(claims?.amr, Math.floor(Date.now() / 1000))
  ) {
    return {
      errores: {},
      mensaje: "El enlace venció. Pedí uno nuevo desde «Olvidé mi contraseña».",
    };
  }
  if (!esRolUsuario(claims?.rol)) {
    await sesion.auth.signOut();
    return { errores: {}, mensaje: "Usuario sin perfil activo." };
  }

  const { error } = await sesion.auth.updateUser({ password: v.valor.nueva });
  if (error) {
    const misma = error.code === "same_password";
    return {
      errores: {
        nueva: misma
          ? "Tiene que ser distinta de la contraseña anterior."
          : "No se aceptó esa contraseña. Probá con otra.",
      },
      mensaje: "No se pudo cambiar la contraseña.",
    };
  }

  // Si tenia una clave temporal pendiente, ya eligio una propia.
  const { error: errorMarca } = await crearClienteServicio()
    .from("perfil")
    .update({ debe_cambiar_clave: false })
    .eq("id", userId);
  if (errorMarca) {
    console.error("[recuperar-clave] debe_cambiar_clave", errorMarca);
  }

  const { data: refrescada } = await sesion.auth.refreshSession();
  const rol = refrescada.session
    ? (await sesion.auth.getClaims()).data?.claims?.rol
    : undefined;
  redirect(
    esRolUsuario(rol) ? rutaInicial(rol, errorMarca !== null) : "/login",
  );
}
