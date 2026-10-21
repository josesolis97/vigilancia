export type RolUsuario = "guardia" | "supervisor" | "admin";
export type DecisionAcceso = "permitir" | "login" | "denegar";

const esRuta = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/**
 * Decide el acceso a una ruta segun el rol del claim del JWT.
 * `rol === null` significa sin sesion (o sesion sin claims utilizables).
 */
export function decidirAcceso(
  pathname: string,
  rol: RolUsuario | null,
): DecisionAcceso {
  const enPanel = esRuta(pathname, "/panel");
  const enGuardia = esRuta(pathname, "/guardia");
  if (!enPanel && !enGuardia) return "permitir";
  if (rol === null) return "login";
  if (enPanel && rol === "guardia") return "denegar";
  return "permitir";
}

export function rutaInicial(rol: RolUsuario): string {
  return rol === "guardia" ? "/guardia" : "/panel";
}

export function esRolUsuario(valor: unknown): valor is RolUsuario {
  return valor === "guardia" || valor === "supervisor" || valor === "admin";
}
