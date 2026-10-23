/** Reglas de negocio de la gestion de usuarios (puras). */

export type MotivoCambioInvalido = "desactivacion_propia" | "rol_propio";

/**
 * Un admin no puede degradarse ni desactivarse a si mismo (otro admin debe hacerlo).
 * Reafirmar el rol actual no es un cambio.
 */
export function validarCambioDeUsuario(p: {
  actorId: string;
  objetivoId: string;
  rolActual: string;
  nuevoRol?: string;
  desactivar?: boolean;
}): MotivoCambioInvalido | null {
  if (p.actorId !== p.objetivoId) return null;
  if (p.desactivar) return "desactivacion_propia";
  if (p.nuevoRol !== undefined && p.nuevoRol !== p.rolActual) {
    return "rol_propio";
  }
  return null;
}

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Busqueda por nombre o email (sin distinguir mayusculas ni tildes) y filtro por rol. */
export function filtrarUsuarios<
  T extends { nombre: string; email: string; rol: string },
>(usuarios: T[], filtro: { texto: string; rol: string }): T[] {
  const texto = sinTildes(filtro.texto.trim());
  return usuarios.filter(
    (u) =>
      (filtro.rol === "todos" || u.rol === filtro.rol) &&
      (texto === "" ||
        sinTildes(u.nombre).includes(texto) ||
        sinTildes(u.email).includes(texto)),
  );
}
