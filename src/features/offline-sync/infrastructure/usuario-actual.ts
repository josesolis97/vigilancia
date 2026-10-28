/**
 * Usuario de la sesion de Supabase leido de las cookies del navegador, SIN red.
 *
 * Sirve para decidir de quien es la informacion local que se muestra cuando no hay servidor
 * (shell offline) y para comprobar, antes de cada envio, que la sesion que enviaria sigue
 * siendo la del dueno de la cola. NO valida la firma ni el vencimiento del token: es solo un
 * selector de datos locales. La autoridad es siempre el servidor (RLS + RPC con la sesion).
 *
 * Formato de @supabase/ssr: cookie `sb-<ref>-auth-token` con `base64-<base64url(JSON)>` (o
 * JSON plano), partida en `.0`, `.1`, ... si supera el limite de tamano.
 */

const PREFIJO_BASE64 = "base64-";
const NOMBRE_SESION = /^(sb-.+-auth-token)(?:\.(\d+))?$/;

function decodificarBase64Url(texto: string): string {
  const base64 = texto.replace(/-/g, "+").replace(/_/g, "/");
  const relleno = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binario = atob(relleno);
  const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function leerCookies(cookies: string) {
  const mapa = new Map<string, string>();
  for (const par of cookies.split(";")) {
    const i = par.indexOf("=");
    if (i < 0) continue;
    const nombre = par.slice(0, i).trim();
    const valor = par.slice(i + 1).trim();
    try {
      mapa.set(nombre, decodeURIComponent(valor));
    } catch {
      mapa.set(nombre, valor);
    }
  }
  return mapa;
}

/**
 * Nombre de la cookie de sesion que supabase-js deriva de la URL del proyecto
 * (`sb-<primer label del host>-auth-token`). En localhost conviven cookies de varios
 * proyectos: con este nombre se lee solo la de este.
 */
export function nombreCookieSesion(supabaseUrl: string): string | null {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

function valorDeSesion(
  cookies: Map<string, string>,
  nombreBase: string | null,
): string | null {
  const trozos: { base: string; n: number; valor: string }[] = [];
  for (const [nombre, valor] of cookies) {
    const m = NOMBRE_SESION.exec(nombre);
    if (!m) continue;
    if (nombreBase && m[1] !== nombreBase) continue;
    trozos.push({
      base: m[1],
      n: m[2] === undefined ? -1 : Number(m[2]),
      valor,
    });
  }
  if (trozos.length === 0) return null;
  const base = trozos[0].base;
  return trozos
    .filter((t) => t.base === base)
    .sort((a, b) => a.n - b.n)
    .map((t) => t.valor)
    .join("");
}

function subDelJwt(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const partes = token.split(".");
  if (partes.length < 2) return null;
  try {
    const sub = (
      JSON.parse(decodificarBase64Url(partes[1])) as { sub?: unknown }
    ).sub;
    return typeof sub === "string" && sub !== "" ? sub : null;
  } catch {
    return null;
  }
}

/**
 * `sub` del usuario con sesion en estas cookies (`document.cookie`), o null. Con
 * `nombreBase` (ver nombreCookieSesion) solo mira la cookie de ese proyecto.
 */
export function usuarioDeCookies(
  cookies: string,
  nombreBase: string | null = null,
): string | null {
  const bruto = valorDeSesion(leerCookies(cookies), nombreBase);
  if (!bruto) return null;
  try {
    const json = bruto.startsWith(PREFIJO_BASE64)
      ? decodificarBase64Url(bruto.slice(PREFIJO_BASE64.length))
      : bruto;
    const sesion = JSON.parse(json) as {
      access_token?: unknown;
      user?: { id?: unknown } | null;
    };
    const delToken = subDelJwt(sesion.access_token);
    if (delToken) return delToken;
    const id = sesion.user?.id;
    return typeof id === "string" && id !== "" ? id : null;
  } catch {
    return null;
  }
}
