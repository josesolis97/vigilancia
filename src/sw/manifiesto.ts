export type EntradaPrecache = { url: string; revision: string | null };

/** Archivos fijos que el shell offline necesita ademas de los estaticos de Next. */
const FIJOS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
];

/**
 * Entradas del precache del service worker. `archivos` son rutas relativas a `.next/static`.
 * Los estaticos de Next llevan hash en el nombre (sin revision); el shell offline es un
 * documento: se versiona con el id del build para invalidarse en cada deploy.
 */
export function armarEntradasPrecache(
  archivos: string[],
  buildId: string,
): EntradaPrecache[] {
  const vistos = new Set<string>();
  const entradas: EntradaPrecache[] = [{ url: "/offline", revision: buildId }];
  for (const url of FIJOS) entradas.push({ url, revision: buildId });
  for (const a of archivos) {
    if (a.endsWith(".map")) continue;
    const ruta = a
      .replaceAll("\\", "/")
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    const url = `/_next/static/${ruta}`;
    if (vistos.has(url)) continue;
    vistos.add(url);
    entradas.push({ url, revision: null });
  }
  return entradas;
}

/** Navegaciones que, sin red, se resuelven con el shell offline del guardia. */
export function esNavegacionDelGuardia(pathname: string): boolean {
  return /^\/guardia(\/|$)/.test(pathname) || /^\/q\/[^/]+\/?$/.test(pathname);
}
