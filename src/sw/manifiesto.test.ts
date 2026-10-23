import { describe, expect, it } from "vitest";

import { armarEntradasPrecache, esNavegacionDelGuardia } from "./manifiesto";

describe("armarEntradasPrecache", () => {
  const archivos = [
    "chunks/app-123.js",
    "chunks/app-123.js.map",
    "css/estilos.css",
    "media/fuente.woff2",
    "BUILD/_buildManifest.js",
  ];

  it("precachea los estaticos de Next con su URL publica y sin revision (nombres con hash)", () => {
    const e = armarEntradasPrecache(archivos, "build-1");
    expect(e).toContainEqual({
      url: "/_next/static/chunks/app-123.js",
      revision: null,
    });
    expect(e).toContainEqual({
      url: "/_next/static/css/estilos.css",
      revision: null,
    });
    expect(e).toContainEqual({
      url: "/_next/static/media/fuente.woff2",
      revision: null,
    });
  });

  it("no precachea source maps", () => {
    const e = armarEntradasPrecache(archivos, "build-1");
    expect(e.some((x) => x.url.endsWith(".map"))).toBe(false);
  });

  it("incluye el shell offline versionado por build, el manifest y los iconos", () => {
    const e = armarEntradasPrecache([], "build-1");
    expect(e).toContainEqual({ url: "/offline", revision: "build-1" });
    expect(e.map((x) => x.url)).toEqual(
      expect.arrayContaining([
        "/manifest.webmanifest",
        "/icons/icon-192.png",
        "/icons/icon-512.png",
      ]),
    );
  });

  it("normaliza separadores de Windows y escapa caracteres especiales", () => {
    const e = armarEntradasPrecache(["chunks\\a b.js"], "b");
    expect(e).toContainEqual({
      url: "/_next/static/chunks/a%20b.js",
      revision: null,
    });
  });

  it("sin duplicados", () => {
    const e = armarEntradasPrecache(["a.js", "a.js"], "b");
    expect(e.filter((x) => x.url === "/_next/static/a.js")).toHaveLength(1);
  });
});

describe("esNavegacionDelGuardia", () => {
  it("las pantallas del guardia y el enlace del QR caen al shell offline", () => {
    for (const p of [
      "/guardia",
      "/guardia/",
      "/guardia/rondas/abc",
      "/guardia/novedades/nueva",
      "/q/AbCdEfGhIjKlMnOpQrStUv",
    ]) {
      expect(esNavegacionDelGuardia(p)).toBe(true);
    }
  });
  it("el panel, el login y la raiz NO", () => {
    for (const p of [
      "/",
      "/login",
      "/panel",
      "/panel/objetivos",
      "/guardiax",
      "/offline",
      "/api/cron/ejecuciones",
      "/quien",
      "/q/abc/extra",
    ]) {
      expect(esNavegacionDelGuardia(p)).toBe(false);
    }
  });
});
