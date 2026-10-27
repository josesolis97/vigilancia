import { generarClaveTemporal } from "@/features/usuarios/domain/clave";
import type {
  Contexto,
  Fallo,
  Resultado,
} from "@/features/usuarios/application/servicio-usuarios";

import { validarNuevaEmpresa, type CrudoEmpresa } from "../domain/validaciones";

/**
 * Casos de uso del operador de la plataforma (dueno del SaaS). Usan service_role, que
 * bypassa RLS: CADA operacion empieza por `exigirOperador`, que relee operador_plataforma
 * (el claim `plataforma` solo sirve para la UI). Sin imports de Next.
 */

const NO_AUTORIZADO: Fallo = {
  ok: false,
  mensaje: "Solo el operador de la plataforma puede gestionar empresas.",
};
const ERROR_GENERICO: Fallo = {
  ok: false,
  mensaje: "No se pudo completar la operación. Probá de nuevo.",
};

const aleatorioPorDefecto = (n: number) =>
  crypto.getRandomValues(new Uint8Array(n));

export async function exigirOperador(
  ctx: Contexto,
): Promise<{ ok: true; operadorId: string } | Fallo> {
  const { data } = await ctx.sesion.auth.getClaims();
  const claims = data?.claims;
  const id = claims?.sub;
  if (claims?.plataforma !== true || typeof id !== "string") {
    return NO_AUTORIZADO;
  }
  const { data: fila, error } = await ctx.servicio
    .from("operador_plataforma")
    .select("usuario_id")
    .eq("usuario_id", id)
    .maybeSingle();
  if (error || !fila) return NO_AUTORIZADO;
  return { ok: true, operadorId: id };
}

/**
 * Alta de una empresa cliente con su primer administrador (clave temporal, debe cambiarla
 * al ingresar). Si algo falla a mitad de camino se deshace lo creado.
 */
export async function crearEmpresa(
  ctx: Contexto,
  crudo: CrudoEmpresa,
): Promise<
  Resultado<{ empresaId: string; email: string; claveTemporal: string }>
> {
  const auth = await exigirOperador(ctx);
  if (!auth.ok) return auth;

  const v = validarNuevaEmpresa(crudo);
  if (!v.ok) {
    return {
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: v.errores,
    };
  }
  const { nombre, adminNombre, adminEmail } = v.valor;

  const { data: empresa, error: errorEmpresa } = await ctx.servicio
    .from("empresa")
    .insert({ nombre })
    .select("id")
    .single();
  if (errorEmpresa || !empresa) return ERROR_GENERICO;
  const empresaId = empresa.id as string;
  const borrarEmpresa = () =>
    ctx.servicio.from("empresa").delete().eq("id", empresaId);

  const claveTemporal = generarClaveTemporal(
    ctx.aleatorio ?? aleatorioPorDefecto,
  );
  const { data: creado, error: errorAuth } =
    await ctx.servicio.auth.admin.createUser({
      email: adminEmail,
      password: claveTemporal,
      email_confirm: true,
    });
  if (errorAuth || !creado.user) {
    await borrarEmpresa();
    if (
      errorAuth?.code === "email_exists" ||
      /already|registered/i.test(errorAuth?.message ?? "")
    ) {
      return {
        ok: false,
        mensaje: "Revisá los datos del formulario.",
        errores: { adminEmail: "Ya existe un usuario con ese email." },
      };
    }
    return ERROR_GENERICO;
  }
  const adminId = creado.user.id;

  const { error: errorPerfil } = await ctx.servicio.from("perfil").insert({
    id: adminId,
    empresa_id: empresaId,
    rol: "admin",
    nombre: adminNombre,
    debe_cambiar_clave: true,
  });
  if (errorPerfil) {
    await ctx.servicio.auth.admin.deleteUser(adminId);
    await borrarEmpresa();
    return ERROR_GENERICO;
  }
  return { ok: true, empresaId, email: adminEmail, claveTemporal };
}
