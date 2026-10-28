/**
 * Service worker del guardia (R6.1). Se compila aparte con esbuild (scripts/construir-sw.ts):
 * el plugin de Serwist para Turbopack no soporta cacheComponents. Hace dos cosas:
 *  - precachea el shell offline (/offline), los estaticos de Next, el manifest y los iconos;
 *  - cuando una pantalla de /guardia o un enlace /q/{token} no se puede pedir al servidor,
 *    entrega el shell offline, que arma la pantalla desde IndexedDB.
 * Los datos NUNCA se cachean aca: viven en IndexedDB (cola, cache), no en Cache Storage.
 */
import { NetworkOnly, Serwist, type PrecacheEntry } from "serwist";

import { esNavegacionDelGuardia } from "./manifiesto";

// Lo reemplaza esbuild (define) con las entradas de precache del build.
declare const __SW_MANIFEST: (PrecacheEntry | string)[];

const serwist = new Serwist({
  precacheEntries: __SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ request, url }) =>
        request.mode === "navigate" && esNavegacionDelGuardia(url.pathname),
      // Con senal mala (lie-fi) la pagina no debe colgarse: a los 6 s se usa el shell offline.
      handler: new NetworkOnly({ networkTimeoutSeconds: 6 }),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) =>
          request.destination === "document" &&
          esNavegacionDelGuardia(new URL(request.url).pathname),
      },
    ],
  },
});

serwist.addEventListeners();
