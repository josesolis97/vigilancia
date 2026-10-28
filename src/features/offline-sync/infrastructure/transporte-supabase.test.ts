// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { ItemCola } from "../domain/cola";
import type { Almacen } from "./almacen-idb";
import {
  crearTransporteSupabase,
  type ClienteTransporte,
} from "./transporte-supabase";

type Rpc = ClienteTransporte["rpc"];

function cliente(
  parcial: {
    rpc?: Rpc;
    upload?: (
      path: string,
      blob: Blob,
      opts: { contentType: string; upsert: boolean },
    ) => Promise<{ error: { message: string; statusCode?: string } | null }>;
    exists?: (path: string) => Promise<{
      data: boolean | null;
      error: { message: string } | null;
    }>;
  } = {},
) {
  const rpc = vi.fn(
    parcial.rpc ??
      (async () => ({ data: { id: "fila" }, error: null, status: 200 })),
  );
  const upload = vi.fn(parcial.upload ?? (async () => ({ error: null })));
  const exists = vi.fn(
    parcial.exists ?? (async () => ({ data: false, error: null })),
  );
  const c: ClienteTransporte = {
    rpc,
    storage: { from: () => ({ upload, exists }) },
  };
  return { c, rpc, upload, exists };
}

const base = {
  id: "uuid-1",
  duenoId: "user-1",
  dispositivoEn: "2026-01-10T12:00:00.000Z",
  creadoSeq: 1,
  estado: "enviando" as const,
  intentos: 0,
  proximoIntento: null,
  errorMotivo: null,
};
const ENVIADO_EN = "2026-01-10T15:00:00.000Z";

function almacenCon(blob?: Blob): Almacen {
  return { leerBlob: async () => blob } as unknown as Almacen;
}
const ctx = (blob?: Blob) => ({
  almacen: almacenCon(blob),
  enviadoEn: ENVIADO_EN,
});

const fichaje: ItemCola = {
  ...base,
  tipo: "fichaje",
  payload: {
    objetivoId: "obj-1",
    tipo: "ingreso",
    lat: -34.6,
    lng: -58.4,
    precisionM: 12,
  },
};
const escaneo: ItemCola = {
  ...base,
  tipo: "escaneo",
  payload: {
    qrToken: "tok-1",
    rondaEjecucionId: "ron-1",
    lat: 1,
    lng: 2,
    precisionM: 7,
  },
};
const novedad: ItemCola = {
  ...base,
  tipo: "novedad",
  payload: {
    objetivoId: "obj-1",
    tipoId: "tipo-1",
    texto: "Puerta abierta",
    adjuntosDeclarados: 2,
    lat: null,
    lng: null,
    precisionM: null,
  },
};
const adjunto: ItemCola = {
  ...base,
  id: "adj-1",
  tipo: "adjunto",
  payload: { novedadId: "nov-1", empresaId: "emp-1" },
};

describe("transporte: RPC de fichaje, escaneo y novedad", () => {
  it("fichaje: llama registrar_fichaje con el UUID de la cola y la hora de captura", async () => {
    const { c, rpc } = cliente();
    const r = await crearTransporteSupabase(c)(fichaje, ctx());
    expect(rpc).toHaveBeenCalledWith("registrar_fichaje", {
      p_id: "uuid-1",
      p_objetivo_id: "obj-1",
      p_tipo: "ingreso",
      p_lat: -34.6,
      p_lng: -58.4,
      p_precision_m: 12,
      p_dispositivo_en: "2026-01-10T12:00:00.000Z",
    });
    expect(r).toEqual({ ok: true, resultado: { id: "fila" } });
  });

  it("escaneo: manda la hora de ENVIO del dispositivo (p_enviado_en) ademas de la de captura", async () => {
    const { c, rpc } = cliente();
    await crearTransporteSupabase(c)(escaneo, ctx());
    expect(rpc).toHaveBeenCalledWith("registrar_escaneo", {
      p_id: "uuid-1",
      p_qr_token: "tok-1",
      p_ronda_ejecucion_id: "ron-1",
      p_lat: 1,
      p_lng: 2,
      p_precision_m: 7,
      p_dispositivo_en: "2026-01-10T12:00:00.000Z",
      p_enviado_en: ENVIADO_EN,
      // Item encolado sin origen (version vieja): cuenta como lectura actual.
      p_origen_ubicacion: "actual",
      p_ubicacion_en: null,
    });
  });

  it("escaneo: manda el origen de la ubicacion (previa con su hora, o sin_gps)", async () => {
    const { c, rpc } = cliente();
    const previa = {
      ...escaneo,
      payload: {
        ...escaneo.payload,
        origenUbicacion: "previa" as const,
        ubicacionEn: "2026-01-10T11:50:00.000Z",
      },
    };
    await crearTransporteSupabase(c)(previa, ctx());
    expect(rpc).toHaveBeenLastCalledWith(
      "registrar_escaneo",
      expect.objectContaining({
        p_origen_ubicacion: "previa",
        p_ubicacion_en: "2026-01-10T11:50:00.000Z",
      }),
    );
    const sinGps = {
      ...escaneo,
      payload: {
        ...escaneo.payload,
        lat: null,
        lng: null,
        precisionM: null,
        origenUbicacion: "sin_gps" as const,
      },
    };
    await crearTransporteSupabase(c)(sinGps, ctx());
    expect(rpc).toHaveBeenLastCalledWith(
      "registrar_escaneo",
      expect.objectContaining({
        p_lat: null,
        p_origen_ubicacion: "sin_gps",
        p_ubicacion_en: null,
      }),
    );
  });

  it("novedad: declara las fotos y manda ubicacion nula si no hubo lectura", async () => {
    const { c, rpc } = cliente();
    await crearTransporteSupabase(c)(novedad, ctx());
    expect(rpc).toHaveBeenCalledWith("registrar_novedad", {
      p_id: "uuid-1",
      p_objetivo_id: "obj-1",
      p_tipo_novedad_id: "tipo-1",
      p_texto: "Puerta abierta",
      p_adjuntos_declarados: 2,
      p_dispositivo_en: "2026-01-10T12:00:00.000Z",
      p_lat: null,
      p_lng: null,
      p_precision_m: null,
    });
  });

  it("un error de validacion 400 es permanente y trae el motivo de dominio", async () => {
    const { c } = cliente({
      rpc: async () => ({
        data: null,
        error: { message: "turno_ya_abierto", code: "P0001" },
        status: 400,
      }),
    });
    expect(await crearTransporteSupabase(c)(fichaje, ctx())).toEqual({
      ok: false,
      clase: "permanente",
      motivo: "turno_ya_abierto",
    });
  });

  it("el motivo del escaneo y de la novedad usa su propio traductor", async () => {
    const e = (message: string) =>
      cliente({
        rpc: async () => ({
          data: null,
          error: { message, code: "P0001" },
          status: 400,
        }),
      }).c;
    expect(
      await crearTransporteSupabase(e("ubicacion_requerida"))(escaneo, ctx()),
    ).toMatchObject({ clase: "permanente", motivo: "ubicacion_requerida" });
    expect(
      await crearTransporteSupabase(e("foto_requerida"))(novedad, ctx()),
    ).toMatchObject({ clase: "permanente", motivo: "foto_requerida" });
  });

  it("403 por permisos es permanente (no_autorizado)", async () => {
    const { c } = cliente({
      rpc: async () => ({
        data: null,
        error: { message: "solo un guardia puede escanear", code: "42501" },
        status: 403,
      }),
    });
    expect(await crearTransporteSupabase(c)(escaneo, ctx())).toEqual({
      ok: false,
      clase: "permanente",
      motivo: "no_autorizado",
    });
  });

  it("un 403 con mensaje generico es no_autorizado", async () => {
    const { c } = cliente({
      rpc: async () => ({
        data: null,
        error: { message: "permission denied for table x", code: "42501" },
        status: 403,
      }),
    });
    expect(await crearTransporteSupabase(c)(fichaje, ctx())).toEqual({
      ok: false,
      clase: "permanente",
      motivo: "no_autorizado",
    });
  });

  it.each([0, 500, 502, 503, 401, 429])(
    "HTTP %i es reintentable",
    async (status) => {
      const { c } = cliente({
        rpc: async () => ({
          data: null,
          error: { message: "x", code: "" },
          status,
        }),
      });
      const r = await crearTransporteSupabase(c)(fichaje, ctx());
      expect(r).toMatchObject({ ok: false, clase: "reintentable" });
    },
  );

  it("si el cliente lanza (sin red) es reintentable y no se pierde", async () => {
    const { c } = cliente({
      rpc: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(await crearTransporteSupabase(c)(fichaje, ctx())).toMatchObject({
      ok: false,
      clase: "reintentable",
    });
  });

  it("un conflicto de serializacion (40001) es reintentable", async () => {
    const { c } = cliente({
      rpc: async () => ({
        data: null,
        error: { message: "could not serialize", code: "40001" },
        status: 409,
      }),
    });
    expect(await crearTransporteSupabase(c)(escaneo, ctx())).toMatchObject({
      clase: "reintentable",
    });
  });
});

describe("transporte: foto (Storage + registrar_adjunto)", () => {
  const foto = new Blob(["jpg"], { type: "image/jpeg" });

  it("sube el blob a empresa/novedad/adjunto.jpg sin upsert y registra el adjunto", async () => {
    const { c, upload, rpc } = cliente();
    const r = await crearTransporteSupabase(c)(adjunto, ctx(foto));
    expect(upload).toHaveBeenCalledWith("emp-1/nov-1/adj-1.jpg", foto, {
      contentType: "image/jpeg",
      upsert: false,
    });
    expect(rpc).toHaveBeenCalledWith("registrar_adjunto", {
      p_id: "adj-1",
      p_novedad_id: "nov-1",
      p_storage_path: "emp-1/nov-1/adj-1.jpg",
    });
    expect(r.ok).toBe(true);
  });

  it("sin el blob en el dispositivo es un fallo permanente (foto_perdida)", async () => {
    const { c, upload } = cliente();
    expect(await crearTransporteSupabase(c)(adjunto, ctx())).toEqual({
      ok: false,
      clase: "permanente",
      motivo: "foto_perdida",
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it.each(["403", "409"])(
    "subida %s (el objeto ya estaba): exists() lo confirma y sigue con el registro",
    async (statusCode) => {
      const { c, exists, rpc } = cliente({
        upload: async () => ({ error: { message: "Duplicate", statusCode } }),
        exists: async () => ({ data: true, error: null }),
      });
      const r = await crearTransporteSupabase(c)(adjunto, ctx(foto));
      expect(exists).toHaveBeenCalledWith("emp-1/nov-1/adj-1.jpg");
      expect(rpc).toHaveBeenCalledWith(
        "registrar_adjunto",
        expect.objectContaining({ p_id: "adj-1" }),
      );
      expect(r.ok).toBe(true);
    },
  );

  it("403 y el objeto NO existe: rechazo real de la politica (permanente)", async () => {
    const { c, rpc } = cliente({
      upload: async () => ({
        error: { message: "new row violates RLS", statusCode: "403" },
      }),
      exists: async () => ({ data: false, error: null }),
    });
    expect(await crearTransporteSupabase(c)(adjunto, ctx(foto))).toEqual({
      ok: false,
      clase: "permanente",
      motivo: "storage_denegado",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("si exists() falla por red no se decide nada: reintentable", async () => {
    const { c } = cliente({
      upload: async () => ({ error: { message: "x", statusCode: "403" } }),
      exists: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(await crearTransporteSupabase(c)(adjunto, ctx(foto))).toMatchObject({
      clase: "reintentable",
    });
  });

  it("si exists() devuelve un error (sin lanzar) tampoco se decide: reintentable", async () => {
    const { c, rpc } = cliente({
      upload: async () => ({ error: { message: "x", statusCode: "409" } }),
      exists: async () => ({ data: null, error: { message: "timeout" } }),
    });
    expect(await crearTransporteSupabase(c)(adjunto, ctx(foto))).toMatchObject({
      clase: "reintentable",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["413", "415", "400"])(
    "subida rechazada %s es permanente",
    async (statusCode) => {
      const { c, exists } = cliente({
        upload: async () => ({ error: { message: "no", statusCode } }),
      });
      expect(
        await crearTransporteSupabase(c)(adjunto, ctx(foto)),
      ).toMatchObject({ clase: "permanente" });
      expect(exists).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "500", "503"])(
    "subida con red caida o 5xx (%s) es reintentable y no registra",
    async (statusCode) => {
      const { c, rpc } = cliente({
        upload: async () => ({ error: { message: "fetch", statusCode } }),
      });
      expect(
        await crearTransporteSupabase(c)(adjunto, ctx(foto)),
      ).toMatchObject({ clase: "reintentable" });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("si el registro del adjunto devuelve 400 es permanente", async () => {
    const { c } = cliente({
      rpc: async () => ({
        data: null,
        error: { message: "adjunto_no_subido", code: "P0001" },
        status: 400,
      }),
    });
    expect(await crearTransporteSupabase(c)(adjunto, ctx(foto))).toMatchObject({
      clase: "permanente",
    });
  });

  it("si el registro falla por red es reintentable (la subida repetida se resuelve con exists)", async () => {
    const { c } = cliente({
      rpc: async () => ({
        data: null,
        error: { message: "fetch", code: "" },
        status: 0,
      }),
    });
    expect(await crearTransporteSupabase(c)(adjunto, ctx(foto))).toMatchObject({
      clase: "reintentable",
    });
  });

  it("si el upload lanza una excepcion es reintentable", async () => {
    const { c } = cliente({
      upload: async () => {
        throw new TypeError("network");
      },
    });
    expect(await crearTransporteSupabase(c)(adjunto, ctx(foto))).toMatchObject({
      clase: "reintentable",
    });
  });
});
