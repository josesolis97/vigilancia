import { describe, expect, it, vi } from "vitest";

import { manejarCronEjecuciones } from "./manejar-cron";

const peticion = (authorization?: string) =>
  new Request("http://localhost/api/cron/ejecuciones", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });

const resultado = { planes: 2, creadas: 5, errores: 0 };

describe("manejarCronEjecuciones", () => {
  it("rechaza con 401 sin cabecera de autorizacion", async () => {
    const generar = vi.fn(async () => resultado);
    const r = await manejarCronEjecuciones(peticion(), {
      secreto: "s3cret",
      generar,
    });
    expect(r.status).toBe(401);
    expect(generar).not.toHaveBeenCalled();
  });

  it("rechaza con 401 un secreto incorrecto (o de otro largo)", async () => {
    const generar = vi.fn(async () => resultado);
    for (const h of [
      "Bearer otro",
      "Bearer s3cret-",
      "s3cret",
      "Basic s3cret",
    ]) {
      const r = await manejarCronEjecuciones(peticion(h), {
        secreto: "s3cret",
        generar,
      });
      expect(r.status, h).toBe(401);
    }
    expect(generar).not.toHaveBeenCalled();
  });

  it("falla cerrado (503) si CRON_SECRET no esta configurado", async () => {
    const generar = vi.fn(async () => resultado);
    for (const secreto of [undefined, ""]) {
      const r = await manejarCronEjecuciones(peticion("Bearer "), {
        secreto,
        generar,
      });
      expect(r.status).toBe(503);
    }
    expect(generar).not.toHaveBeenCalled();
  });

  it("con el secreto correcto genera y devuelve el resumen", async () => {
    const generar = vi.fn(async () => resultado);
    const r = await manejarCronEjecuciones(peticion("Bearer s3cret"), {
      secreto: "s3cret",
      generar,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(resultado);
    expect(generar).toHaveBeenCalledOnce();
  });

  it("responde 500 sin filtrar el error si la generacion falla", async () => {
    const r = await manejarCronEjecuciones(peticion("Bearer s3cret"), {
      secreto: "s3cret",
      generar: async () => {
        throw new Error("detalle interno");
      },
    });
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("detalle interno");
  });
});
