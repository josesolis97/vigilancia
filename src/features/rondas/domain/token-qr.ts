const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Extrae el token de lo que lee la camara: la URL impresa `https://host/q/{token}`
 * (o solo el token). Devuelve null si no parece un token. La validez real la decide
 * el servidor; esto solo evita enviar basura.
 */
export function extraerToken(texto: string): string | null {
  const t = texto.trim();
  if (TOKEN.test(t)) return t;
  let url: URL;
  try {
    url = new URL(t);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const m = /^\/q\/([^/]+)\/?$/.exec(url.pathname);
  return m && TOKEN.test(m[1]) ? m[1] : null;
}
