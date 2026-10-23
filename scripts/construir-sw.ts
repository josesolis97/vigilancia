// Compila el service worker a public/sw.js despues de `next build` (node >= 22.18 ejecuta TS).
// Serwist para Next+Turbopack (@serwist/turbopack) no soporta cacheComponents, asi que se
// arma el precache a mano a partir de .next/static y se bundlea src/sw/sw.ts con esbuild.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { build } from "esbuild";

import { armarEntradasPrecache } from "../src/sw/manifiesto.ts";

const raiz = process.cwd();
const estaticos = join(raiz, ".next", "static");

function listar(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    return statSync(ruta).isDirectory() ? listar(ruta) : [ruta];
  });
}

const buildId = readFileSync(join(raiz, ".next", "BUILD_ID"), "utf8").trim();
const archivos = listar(estaticos).map((f) => relative(estaticos, f));
const entradas = armarEntradasPrecache(archivos, buildId);

await build({
  entryPoints: [join(raiz, "src", "sw", "sw.ts")],
  outfile: join(raiz, "public", "sw.js"),
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  platform: "browser",
  define: { "self.__SW_MANIFEST": JSON.stringify(entradas) },
});

console.log(
  `sw.js: ${entradas.length} entradas de precache (build ${buildId})`,
);
