export type RolUsuario = "guardia" | "supervisor" | "admin";
export type DecisionAcceso = "permitir" | "login" | "denegar" | "cambiar-clave";

export const RUTA_CAMBIAR_CLAVE = "/cambiar-clave";

const esRuta = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/**
 * Decide el acceso a una ruta segun el rol del claim del JWT.
 * `rol === null` significa sin sesion (o sesion sin claims utilizables).
 * `debeCambiarClave` (claim del hook): hasta cambiar la clave temporal solo se accede a
 * /cambiar-clave. `plataforma` (claim del hook): habilita /panel/plataforma.
 */
export function decidirAcceso(
  pathname: string,
  rol: RolUsuario | null,
  debeCambiarClave = false,
  plataforma = false,
): DecisionAcceso {
  if (esRuta(pathname, RUTA_CAMBIAR_CLAVE)) {
    return rol === null ? "login" : "permitir";
  }
  const enPanel = esRuta(pathname, "/panel");
  const enGuardia = esRuta(pathname, "/guardia");
  if (!enPanel && !enGuardia) return "permitir";
  if (rol === null) return "login";
  if (debeCambiarClave) return "cambiar-clave";
  if (enPanel && rol === "guardia") return "denegar";
  if (esRuta(pathname, "/panel/usuarios") && rol !== "admin") return "denegar";
  if (esRuta(pathname, "/panel/plataforma") && !plataforma) return "denegar";
  return "permitir";
}

export function rutaInicial(rol: RolUsuario, debeCambiarClave = false): string {
  if (debeCambiarClave) return RUTA_CAMBIAR_CLAVE;
  return rol === "guardia" ? "/guardia" : "/panel";
}

export function esRolUsuario(valor: unknown): valor is RolUsuario {
  return valor === "guardia" || valor === "supervisor" || valor === "admin";
}
