import type { SupabaseClient } from "@supabase/supabase-js";

import { esRolUsuario, type RolUsuario } from "@/features/auth/domain/acceso";

import { generarClaveTemporal } from "../domain/clave";
import { validarCambioDeUsuario } from "../domain/reglas";
import {
  validarEdicionUsuario,
  validarNuevoUsuario,
  type CrudoUsuario,
} from "../domain/validaciones";

/**
 * Casos de uso de gestion de usuarios. Reciben la sesion del que llama (para verificar
 * quien es con getClaims) y el cliente service_role (que bypassa RLS, por eso CADA operacion
 * empieza por `exigirAdmin` y acota todo a la empresa de las claims del admin, nunca a datos
 * del input). Sin imports de Next: las server actions son envoltorios finos.
 */

export type Contexto = {
  /** Cliente con la sesion del usuario que invoca (cookies). */
  sesion: SupabaseClient;
  /** Cliente service_role. */
  servicio: SupabaseClient;
  /** Fuente aleatoria criptografica (inyectable en tests). */
  aleatorio?: (n: number) => Uint8Array;
};

export type Fallo = {
  ok: false;
  mensaje: string;
  errores?: Record<string, string>;
};
export type Resultado<T> = ({ ok: true } & T) | Fallo;

const NO_AUTORIZADO: Fallo = {
  ok: false,
  mensaje: "Solo un administrador activo puede gestionar usuarios.",
};
const NO_ENCONTRADO: Fallo = { ok: false, mensaje: "Usuario no encontrado." };
const ERROR_GENERICO: Fallo = {
  ok: false,
  mensaje: "No se pudo completar la operación. Probá de nuevo.",
};
const ULTIMO_ADMIN: Fallo = {
  ok: false,
  mensaje: "La empresa debe conservar al menos un administrador activo.",
};

// Ban "indefinido" en GoTrue: 100 anios.
const BAN_INDEFINIDO = "876000h";

const aleatorioPorDefecto = (n: number) =>
  crypto.getRandomValues(new Uint8Array(n));

type Admin = { adminId: string; empresaId: string };

/**
 * Verifica con el JWT (getClaims) Y con el perfil vigente que quien llama es un admin activo.
 * El perfil se relee porque el JWT sigue valido hasta que expira aunque el usuario haya sido
 * desactivado o degradado, y service_role no pasa por RLS.
 */
export async function exigirAdmin(
  ctx: Contexto,
): Promise<{ ok: true; admin: Admin } | Fallo> {
  const { data } = await ctx.sesion.auth.getClaims();
  const claims = data?.claims;
  const adminId = claims?.sub;
  const empresaId = claims?.empresa_id;
  if (
    claims?.rol !== "admin" ||
    typeof adminId !== "string" ||
    typeof empresaId !== "string" ||
    claims.debe_cambiar_clave === true
  ) {
    return NO_AUTORIZADO;
  }
  const { data: perfil } = await ctx.servicio
    .from("perfil")
    .select("rol, activo, empresa_id, debe_cambiar_clave")
    .eq("id", adminId)
    .maybeSingle();
  if (
    !perfil ||
    perfil.activo !== true ||
    perfil.rol !== "admin" ||
    perfil.empresa_id !== empresaId ||
    perfil.debe_cambiar_clave === true
  ) {
    return NO_AUTORIZADO;
  }
  return { ok: true, admin: { adminId, empresaId } };
}

type UsuarioDestino = {
  id: string;
  rol: RolUsuario;
  activo: boolean;
  nombre: string;
};

/** El usuario debe ser de la empresa del admin; si no, "no encontrado" (sin filtrar existencia). */
async function usuarioDeLaEmpresa(
  ctx: Contexto,
  admin: Admin,
  id: string,
): Promise<UsuarioDestino | null> {
  const { data } = await ctx.servicio
    .from("perfil")
    .select("id, rol, activo, nombre")
    .eq("id", id)
    .eq("empresa_id", admin.empresaId)
    .maybeSingle();
  if (!data || !esRolUsuario(data.rol)) return null;
  return {
    id: data.id as string,
    rol: data.rol,
    activo: data.activo as boolean,
    nombre: data.nombre as string,
  };
}

/** Todos los ids deben ser objetivos de la empresa del admin. */
async function objetivosDeLaEmpresa(
  ctx: Contexto,
  admin: Admin,
  ids: string[],
): Promise<boolean> {
  if (ids.length === 0) return true;
  const { data, error } = await ctx.servicio
    .from("objetivo")
    .select("id")
    .eq("empresa_id", admin.empresaId)
    .in("id", ids);
  return !error && (data?.length ?? 0) === ids.length;
}

function esUltimoAdmin(error: { code?: string; message?: string } | null) {
  return error?.code === "23514" && /administrador/.test(error.message ?? "");
}

export async function crearUsuario(
  ctx: Contexto,
  crudo: CrudoUsuario,
): Promise<Resultado<{ id: string; email: string; claveTemporal: string }>> {
  const auth = await exigirAdmin(ctx);
  if (!auth.ok) return auth;
  const { admin } = auth;

  const v = validarNuevoUsuario(crudo);
  if (!v.ok) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: v.errores,
    };
  }
  const { email, nombre, rol, objetivoIds } = v.valor;
  if (!(await objetivosDeLaEmpresa(ctx, admin, objetivoIds))) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: {
        objetivos: "Alguno de los objetivos no existe en tu empresa.",
      },
    };
  }

  const claveTemporal = generarClaveTemporal(
    ctx.aleatorio ?? aleatorioPorDefecto,
  );
  const { data: creado, error: errorAuth } =
    await ctx.servicio.auth.admin.createUser({
      email,
      password: claveTemporal,
      email_confirm: true,
    });
  if (errorAuth || !creado.user) {
    if (
      errorAuth?.code === "email_exists" ||
      /already|registered/i.test(errorAuth?.message ?? "")
    ) {
      return {
        ok: false,
        mensaje: "Revisá los datos del formulario.",
        errores: { email: "Ya existe un usuario con ese email." },
      };
    }
    return ERROR_GENERICO;
  }
  const id = creado.user.id;

  const deshacer = async () => {
    await ctx.servicio.from("perfil").delete().eq("id", id);
    await ctx.servicio.auth.admin.deleteUser(id);
  };

  const { error: errorPerfil } = await ctx.servicio.from("perfil").insert({
    id,
    empresa_id: admin.empresaId,
    rol,
    nombre,
    debe_cambiar_clave: true,
  });
  if (errorPerfil) {
    await ctx.servicio.auth.admin.deleteUser(id);
    return ERROR_GENERICO;
  }

  if (objetivoIds.length > 0) {
    const { error } = await ctx.servicio.from("asignacion_objetivo").insert(
      objetivoIds.map((objetivo_id) => ({
        guardia_id: id,
        objetivo_id,
        empresa_id: admin.empresaId,
      })),
    );
    if (error) {
      await deshacer();
      return ERROR_GENERICO;
    }
  }
  return { ok: true, id, email, claveTemporal };
}

export async function editarUsuario(
  ctx: Contexto,
  id: string,
  crudo: Omit<CrudoUsuario, "email">,
): Promise<Resultado<object>> {
  const auth = await exigirAdmin(ctx);
  if (!auth.ok) return auth;
  const { admin } = auth;

  const v = validarEdicionUsuario(crudo);
  if (!v.ok) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: v.errores,
    };
  }
  const { nombre, rol, objetivoIds } = v.valor;

  const usuario = await usuarioDeLaEmpresa(ctx, admin, id);
  if (!usuario) return NO_ENCONTRADO;

  const motivo = validarCambioDeUsuario({
    actorId: admin.adminId,
    objetivoId: usuario.id,
    rolActual: usuario.rol,
    nuevoRol: rol,
  });
  if (motivo) {
    return {
      ok: false,
      mensaje: "No podés cambiar tu propio rol: pedile a otro administrador.",
    };
  }
  if (!(await objetivosDeLaEmpresa(ctx, admin, objetivoIds))) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: {
        objetivos: "Alguno de los objetivos no existe en tu empresa.",
      },
    };
  }

  // empresa_id NO se toca: el update se acota a la empresa del admin.
  const { error } = await ctx.servicio
    .from("perfil")
    .update({ nombre, rol })
    .eq("id", usuario.id)
    .eq("empresa_id", admin.empresaId);
  if (error) return esUltimoAdmin(error) ? ULTIMO_ADMIN : ERROR_GENERICO;

  const { data: actuales, error: errorLectura } = await ctx.servicio
    .from("asignacion_objetivo")
    .select("objetivo_id")
    .eq("guardia_id", usuario.id)
    .eq("empresa_id", admin.empresaId);
  if (errorLectura) return ERROR_GENERICO;
  const actualesIds = (actuales ?? []).map((a) => a.objetivo_id as string);
  const quitar = actualesIds.filter((o) => !objetivoIds.includes(o));
  const agregar = objetivoIds.filter((o) => !actualesIds.includes(o));

  if (quitar.length > 0) {
    const { error: e } = await ctx.servicio
      .from("asignacion_objetivo")
      .delete()
      .eq("guardia_id", usuario.id)
      .eq("empresa_id", admin.empresaId)
      .in("objetivo_id", quitar);
    if (e) return ERROR_GENERICO;
  }
  if (agregar.length > 0) {
    const { error: e } = await ctx.servicio.from("asignacion_objetivo").insert(
      agregar.map((objetivo_id) => ({
        guardia_id: usuario.id,
        objetivo_id,
        empresa_id: admin.empresaId,
      })),
    );
    if (e) return ERROR_GENERICO;
  }
  return { ok: true };
}

/**
 * Desactiva (baja logica + ban en GoTrue) o reactiva. El perfil se cambia primero porque la
 * base impone "al menos un admin activo"; si GoTrue falla se revierte el perfil.
 */
export async function cambiarEstadoUsuario(
  ctx: Contexto,
  id: string,
  activo: boolean,
): Promise<Resultado<object>> {
  const auth = await exigirAdmin(ctx);
  if (!auth.ok) return auth;
  const { admin } = auth;

  const usuario = await usuarioDeLaEmpresa(ctx, admin, id);
  if (!usuario) return NO_ENCONTRADO;
  if (
    validarCambioDeUsuario({
      actorId: admin.adminId,
      objetivoId: usuario.id,
      rolActual: usuario.rol,
      desactivar: !activo,
    })
  ) {
    return { ok: false, mensaje: "No podés desactivarte a vos mismo." };
  }

  const { error } = await ctx.servicio
    .from("perfil")
    .update({ activo })
    .eq("id", usuario.id)
    .eq("empresa_id", admin.empresaId);
  if (error) return esUltimoAdmin(error) ? ULTIMO_ADMIN : ERROR_GENERICO;

  const { error: errorAuth } = await ctx.servicio.auth.admin.updateUserById(
    usuario.id,
    {
      ban_duration: activo ? "none" : BAN_INDEFINIDO,
    },
  );
  if (errorAuth) {
    await ctx.servicio
      .from("perfil")
      .update({ activo: !activo })
      .eq("id", usuario.id)
      .eq("empresa_id", admin.empresaId);
    return ERROR_GENERICO;
  }
  return { ok: true };
}

export async function restablecerClaveUsuario(
  ctx: Contexto,
  id: string,
): Promise<Resultado<{ claveTemporal: string }>> {
  const auth = await exigirAdmin(ctx);
  if (!auth.ok) return auth;
  const { admin } = auth;

  const usuario = await usuarioDeLaEmpresa(ctx, admin, id);
  if (!usuario) return NO_ENCONTRADO;
  if (usuario.id === admin.adminId) {
    return {
      ok: false,
      mensaje:
        "Para cambiar tu propia contraseña usá «Cambiar contraseña» del menú.",
    };
  }
  if (!usuario.activo) {
    return {
      ok: false,
      mensaje: "Reactivá al usuario antes de restablecer su contraseña.",
    };
  }

  const claveTemporal = generarClaveTemporal(
    ctx.aleatorio ?? aleatorioPorDefecto,
  );
  // Primero la marca: si falla el cambio de clave, el usuario solo debera cambiarla igual.
  const { error } = await ctx.servicio
    .from("perfil")
    .update({ debe_cambiar_clave: true })
    .eq("id", usuario.id)
    .eq("empresa_id", admin.empresaId);
  if (error) return ERROR_GENERICO;
  const { error: errorAuth } = await ctx.servicio.auth.admin.updateUserById(
    usuario.id,
    {
      password: claveTemporal,
    },
  );
  if (errorAuth) return ERROR_GENERICO;
  return { ok: true, claveTemporal };
}
