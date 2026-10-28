import {
  NOMBRE_MAX,
  NOMBRE_MIN,
  normalizarEmail,
  type ResultadoValidacion,
} from "@/features/usuarios/domain/validaciones";

/** Validaciones del alta de una empresa cliente con su primer administrador (puras). */

export type CrudoEmpresa = {
  nombre?: string;
  adminNombre?: string;
  adminEmail?: string;
};

export type NuevaEmpresa = {
  nombre: string;
  adminNombre: string;
  adminEmail: string;
};

const MSG_NOMBRE = `El nombre debe tener entre ${NOMBRE_MIN} y ${NOMBRE_MAX} caracteres.`;

function nombreValido(crudo: string | undefined): string | null {
  const nombre = (crudo ?? "").trim().replace(/\s+/g, " ");
  return nombre.length >= NOMBRE_MIN && nombre.length <= NOMBRE_MAX
    ? nombre
    : null;
}

export function validarNuevaEmpresa(
  crudo: CrudoEmpresa,
): ResultadoValidacion<NuevaEmpresa> {
  const errores: Record<string, string> = {};
  const nombre = nombreValido(crudo.nombre);
  if (!nombre) errores.nombre = MSG_NOMBRE;
  const adminNombre = nombreValido(crudo.adminNombre);
  if (!adminNombre) errores.adminNombre = MSG_NOMBRE;
  const adminEmail = normalizarEmail(crudo.adminEmail ?? "");
  if (!adminEmail) errores.adminEmail = "Ingresá un email válido.";
  if (!nombre || !adminNombre || !adminEmail) return { ok: false, errores };
  return { ok: true, valor: { nombre, adminNombre, adminEmail } };
}
