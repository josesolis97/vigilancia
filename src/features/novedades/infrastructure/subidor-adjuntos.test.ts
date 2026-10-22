import { describe, expect, it, vi } from "vitest";

import { crearSubidor, type ClienteSubida } from "./subidor-adjuntos";

type ErrorStorage = { message: string; statusCode?: string } | null;
type ErrorRpc = { message: string; code?: string } | null;

function cliente(upload: ErrorStorage, rpc: ErrorRpc) {
  const subir = vi.fn(async () => ({ error: upload }));
  const llamar = vi.fn(async () => ({ error: rpc }));
  const c: ClienteSubida = {
    storage: { from: vi.fn(() => ({ upload: subir })) },
    rpc: llamar,
  };
  return { c, subir, llamar };
}

const datos = {
  empresaId: "emp",
  novedadId: "nov",
  adjuntoId: "adj",
  foto: new Blob(["x"], { type: "image/jpeg" }),
};

describe("subidor de adjuntos", () => {
  it("sube a la ruta empresa/novedad/adjunto.jpg sin upsert y registra el adjunto", async () => {
    const { c, subir, llamar } = cliente(null, null);
    const r = await crearSubidor(c).subir(datos);
    expect(r).toEqual({ ok: true });
    expect(c.storage.from).toHaveBeenCalledWith("novedades");
    expect(subir).toHaveBeenCalledWith("emp/nov/adj.jpg", datos.foto, {
      contentType: "image/jpeg",
      upsert: false,
    });
    expect(llamar).toHaveBeenCalledWith("registrar_adjunto", {
      p_id: "adj",
      p_novedad_id: "nov",
      p_storage_path: "emp/nov/adj.jpg",
    });
  });

  it("un 409 (ya subida) es exito: sigue y registra el adjunto (reintento idempotente)", async () => {
    const { c, llamar } = cliente(
      { message: "The resource already exists", statusCode: "409" },
      null,
    );
    expect(await crearSubidor(c).subir(datos)).toEqual({ ok: true });
    expect(llamar).toHaveBeenCalledTimes(1);
  });

  it("otro error de Storage no registra el adjunto y es reintentable", async () => {
    const { c, llamar } = cliente({ message: "Failed to fetch" }, null);
    expect(await crearSubidor(c).subir(datos)).toEqual({
      ok: false,
      motivo: "reintentable",
    });
    expect(llamar).not.toHaveBeenCalled();
  });

  it("un rechazo de politica/tamano (4xx) no es reintentable", async () => {
    const { c } = cliente(
      {
        message: "new row violates row-level security policy",
        statusCode: "403",
      },
      null,
    );
    expect(await crearSubidor(c).subir(datos)).toEqual({
      ok: false,
      motivo: "rechazada",
    });
    const { c: c2 } = cliente({ message: "too big", statusCode: "413" }, null);
    expect(await crearSubidor(c2).subir(datos)).toEqual({
      ok: false,
      motivo: "rechazada",
    });
  });

  it.each([
    ["400", "rechazada"],
    ["499", "rechazada"],
    ["500", "reintentable"],
    ["503", "reintentable"],
  ] as const)("Storage %s -> %s", async (statusCode, motivo) => {
    const { c } = cliente({ message: "x", statusCode }, null);
    expect(await crearSubidor(c).subir(datos)).toEqual({ ok: false, motivo });
  });

  it("un error de PostgREST (PGRST*, p. ej. JWT vencido) es reintentable", async () => {
    const { c } = cliente(null, { message: "JWT expired", code: "PGRST303" });
    expect(await crearSubidor(c).subir(datos)).toEqual({
      ok: false,
      motivo: "reintentable",
    });
  });

  it("falla de red en la RPC es reintentable; error de negocio (42501/P0001) no", async () => {
    const red = cliente(null, { message: "Failed to fetch" });
    expect(await crearSubidor(red.c).subir(datos)).toEqual({
      ok: false,
      motivo: "reintentable",
    });
    const negocio = cliente(null, {
      message: "adjuntos_excedidos",
      code: "P0001",
    });
    expect(await crearSubidor(negocio.c).subir(datos)).toEqual({
      ok: false,
      motivo: "rechazada",
    });
    const permiso = cliente(null, {
      message: "novedad no accesible",
      code: "42501",
    });
    expect(await crearSubidor(permiso.c).subir(datos)).toEqual({
      ok: false,
      motivo: "rechazada",
    });
  });

  it("una excepcion de red al subir se trata como reintentable", async () => {
    const c: ClienteSubida = {
      storage: {
        from: () => ({
          upload: async () => {
            throw new TypeError("fetch failed");
          },
        }),
      },
      rpc: vi.fn(),
    };
    expect(await crearSubidor(c).subir(datos)).toEqual({
      ok: false,
      motivo: "reintentable",
    });
  });
});
