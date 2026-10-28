import { esRolUsuario, type RolUsuario } from "@/features/auth/domain/acceso";

/** Validaciones de dominio de la gestion de usuarios (puras, sin IO). */

export type ResultadoValidacion<T> =
  { ok: true; valor: T } | { ok: false; errores: Record<string, string> };

export type CrudoUsuario = {
  email?: string;
  nombre?: string;
  rol?: string;
  objetivos?: string[];
};

export type NuevoUsuario = {
  email: string;
  nombre: string;
  rol: RolUsuario;
  objetivoIds: string[];
};

export type EdicionUsuario = {
  nombre: string;
  rol: RolUsuario;
  objetivoIds: string[];
};

export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 80;
const EMAIL_MAX = 254;

const LOCAL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const ETIQUETA_DOMINIO = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Email recortado y en minusculas, o null si no tiene un formato razonable. */
export function normalizarEmail(crudo: string): string | null {
  const email = crudo.trim().toLowerCase();
  if (email.length === 0 || email.length > EMAIL_MAX) return null;
  const partes = email.split("@");
  if (partes.length !== 2) return null;
  const [local, dominio] = partes;
  if (!LOCAL.test(local) || /^\.|\.$|\.\./.test(local)) return null;
  const etiquetas = dominio.split(".");
  if (etiquetas.length < 2) return null;
  if (!etiquetas.every((e) => ETIQUETA_DOMINIO.test(e))) return null;
  if (!/^[a-z]{2,}$/.test(etiquetas[etiquetas.length - 1])) return null;
  return email;
}

function validarNombre(crudo: string | undefined): string | null {
  const nombre = (crudo ?? "").trim();
  return nombre.length >= NOMBRE_MIN && nombre.length <= NOMBRE_MAX
    ? nombre
    : null;
}

const MSG_NOMBRE = `El nombre debe tener entre ${NOMBRE_MIN} y ${NOMBRE_MAX} caracteres.`;
const MSG_ROL = "Elegí un rol válido (guardia, supervisor o administrador).";
const MSG_OBJETIVOS = "Alguno de los objetivos elegidos no es válido.";

/** Solo los guardias tienen objetivos asignados; para otros roles se descartan. */
function objetivosDe(
  rol: RolUsuario | null,
  crudos: string[] | undefined,
  errores: Record<string, string>,
): string[] {
  if (rol !== "guardia") return [];
  const ids = crudos ?? [];
  if (!ids.every((id) => UUID.test(id))) {
    errores.objetivos = MSG_OBJETIVOS;
    return [];
  }
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}

export function validarNuevoUsuario(
  crudo: CrudoUsuario,
): ResultadoValidacion<NuevoUsuario> {
  const errores: Record<string, string> = {};
  const email = normalizarEmail(crudo.email ?? "");
  if (!email) errores.email = "Ingresá un email válido.";
  const nombre = validarNombre(crudo.nombre);
  if (!nombre) errores.nombre = MSG_NOMBRE;
  const rol = esRolUsuario(crudo.rol) ? crudo.rol : null;
  if (!rol) errores.rol = MSG_ROL;
  const objetivoIds = objetivosDe(rol, crudo.objetivos, errores);
  if (Object.keys(errores).length > 0 || !email || !nombre || !rol) {
    return { ok: false, errores };
  }
  return { ok: true, valor: { email, nombre, rol, objetivoIds } };
}

/** El email y la empresa no se editan: ni se leen del formulario. */
export function validarEdicionUsuario(
  crudo: Omit<CrudoUsuario, "email">,
): ResultadoValidacion<EdicionUsuario> {
  const errores: Record<string, string> = {};
  const nombre = validarNombre(crudo.nombre);
  if (!nombre) errores.nombre = MSG_NOMBRE;
  const rol = esRolUsuario(crudo.rol) ? crudo.rol : null;
  if (!rol) errores.rol = MSG_ROL;
  const objetivoIds = objetivosDe(rol, crudo.objetivos, errores);
  if (Object.keys(errores).length > 0 || !nombre || !rol) {
    return { ok: false, errores };
  }
  return { ok: true, valor: { nombre, rol, objetivoIds } };
}
