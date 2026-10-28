import { describe, expect, it } from "vitest";

import {
  aplicarFalla,
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  backoffMs,
  bloqueaGps,
  clasificarRespuesta,
  resumenCola,
  siguienteAccion,
  turnoLocal,
  type ItemCola,
} from "./cola";

let n = 0;
function item(extra: Partial<ItemCola> & Pick<ItemCola, "tipo">): ItemCola {
  n += 1;
  const base = {
    id: `id-${n}`,
    dispositivoEn: "2026-01-10T12:00:00.000Z",
    creadoSeq: n,
    estado: "pendiente" as const,
    intentos: 0,
    proximoIntento: null,
    errorMotivo: null,
  };
  const payloads = {
    fichaje: {
      objetivoId: "obj-1",
      tipo: "ingreso" as const,
      lat: 0,
      lng: 0,
      precisionM: 5,
    },
    escaneo: {
      qrToken: "tok",
      rondaEjecucionId: null,
      lat: 0,
      lng: 0,
      precisionM: 5,
    },
    novedad: {
      objetivoId: "obj-1",
      tipoId: "t",
      texto: "x",
      adjuntosDeclarados: 0,
      lat: null,
      lng: null,
      precisionM: null,
    },
    adjunto: { novedadId: "n1", empresaId: "e1" },
  };
  return { ...base, payload: payloads[extra.tipo], ...extra } as ItemCola;
}

describe("backoffMs (R6.3: backoff exponencial, maximo 5 min)", () => {
  it("sin intentos no espera", () => {
    expect(backoffMs(0)).toBe(0);
  });
  it("duplica con cada intento a partir de la base", () => {
    expect(backoffMs(1)).toBe(BACKOFF_BASE_MS);
    expect(backoffMs(2)).toBe(BACKOFF_BASE_MS * 2);
    expect(backoffMs(3)).toBe(BACKOFF_BASE_MS * 4);
    expect(backoffMs(4)).toBe(BACKOFF_BASE_MS * 8);
  });
  it("nunca supera 5 minutos", () => {
    expect(BACKOFF_MAX_MS).toBe(5 * 60_000);
    expect(backoffMs(30)).toBe(BACKOFF_MAX_MS);
    expect(backoffMs(1000)).toBe(BACKOFF_MAX_MS);
  });
  it("llega al tope y se queda ahi", () => {
    let previo = 0;
    for (let i = 1; i <= 12; i++) {
      const b = backoffMs(i);
      expect(b).toBeGreaterThanOrEqual(previo);
      expect(b).toBeLessThanOrEqual(BACKOFF_MAX_MS);
      previo = b;
    }
    expect(previo).toBe(BACKOFF_MAX_MS);
  });
});

describe("clasificarRespuesta (R6.5: 4xx permanente vs red/5xx reintentable)", () => {
  it.each([400, 403, 404, 409, 410, 413, 415, 422])(
    "HTTP %i es permanente",
    (status) => {
      expect(clasificarRespuesta({ status })).toBe("permanente");
    },
  );
  it.each([500, 502, 503, 504, 599])("HTTP %i es reintentable", (status) => {
    expect(clasificarRespuesta({ status })).toBe("reintentable");
  });
  it.each([401, 408, 425, 429])(
    "HTTP %i (sesion vencida / timeout / limite) es reintentable",
    (status) => {
      expect(clasificarRespuesta({ status })).toBe("reintentable");
    },
  );
  it("sin respuesta (error de red) es reintentable", () => {
    expect(clasificarRespuesta({ status: 0 })).toBe("reintentable");
    expect(clasificarRespuesta({ status: null })).toBe("reintentable");
    expect(clasificarRespuesta({ status: undefined })).toBe("reintentable");
    expect(clasificarRespuesta({ red: true, status: 400 })).toBe(
      "reintentable",
    );
  });
  it("un conflicto de serializacion o deadlock (40001 / 40P01) es reintentable", () => {
    expect(clasificarRespuesta({ status: 409, codigo: "40001" })).toBe(
      "reintentable",
    );
    expect(clasificarRespuesta({ status: 400, codigo: "40P01" })).toBe(
      "reintentable",
    );
  });
  it("un error de PostgREST de infraestructura (PGRST3xx jwt) es reintentable", () => {
    expect(clasificarRespuesta({ status: 401, codigo: "PGRST301" })).toBe(
      "reintentable",
    );
  });
  it("2xx y 3xx no son fallas: se tratan como reintentables por prudencia", () => {
    expect(clasificarRespuesta({ status: 200 })).toBe("reintentable");
    expect(clasificarRespuesta({ status: 302 })).toBe("reintentable");
  });
});

describe("siguienteAccion (FIFO por creadoSeq)", () => {
  const AHORA = 1_000_000;

  it("sin items no hay nada que hacer", () => {
    expect(siguienteAccion([], AHORA)).toEqual({ accion: "nada" });
  });

  it("elige el de menor creadoSeq aunque llegue desordenado", () => {
    const a = item({ tipo: "escaneo", creadoSeq: 30 });
    const b = item({ tipo: "escaneo", creadoSeq: 10 });
    const c = item({ tipo: "escaneo", creadoSeq: 20 });
    expect(siguienteAccion([a, b, c], AHORA)).toEqual({
      accion: "enviar",
      item: b,
    });
  });

  it("los items en error no bloquean: se saltea al siguiente (R6.5)", () => {
    const roto = item({ tipo: "escaneo", creadoSeq: 1, estado: "error" });
    const ok = item({ tipo: "escaneo", creadoSeq: 2 });
    expect(siguienteAccion([roto, ok], AHORA)).toEqual({
      accion: "enviar",
      item: ok,
    });
  });

  it("solo items en error: nada", () => {
    const roto = item({ tipo: "escaneo", estado: "error" });
    expect(siguienteAccion([roto], AHORA)).toEqual({ accion: "nada" });
  });

  it("un item en backoff BLOQUEA a los posteriores (se conserva el orden)", () => {
    const espera = item({
      tipo: "fichaje",
      creadoSeq: 1,
      intentos: 2,
      proximoIntento: AHORA + 5_000,
    });
    const despues = item({ tipo: "escaneo", creadoSeq: 2 });
    expect(siguienteAccion([espera, despues], AHORA)).toEqual({
      accion: "esperar",
      hasta: AHORA + 5_000,
    });
  });

  it("cuando vence el backoff se reintenta (borde inclusivo)", () => {
    const listo = item({
      tipo: "fichaje",
      creadoSeq: 1,
      proximoIntento: AHORA,
    });
    expect(siguienteAccion([listo], AHORA)).toEqual({
      accion: "enviar",
      item: listo,
    });
    const casi = item({
      tipo: "fichaje",
      creadoSeq: 1,
      proximoIntento: AHORA + 1,
    });
    expect(siguienteAccion([casi], AHORA)).toEqual({
      accion: "esperar",
      hasta: AHORA + 1,
    });
  });

  it("un item 'enviando' (otra pestana lo esta mandando) tampoco se duplica", () => {
    const enviando = item({
      tipo: "escaneo",
      creadoSeq: 1,
      estado: "enviando",
    });
    const otro = item({ tipo: "escaneo", creadoSeq: 2 });
    expect(siguienteAccion([enviando, otro], AHORA)).toEqual({
      accion: "esperar",
      hasta: null,
    });
  });

  it("no muta la lista original", () => {
    const a = item({ tipo: "escaneo", creadoSeq: 2 });
    const b = item({ tipo: "escaneo", creadoSeq: 1 });
    const lista = [a, b];
    siguienteAccion(lista, AHORA);
    expect(lista).toEqual([a, b]);
  });
});

describe("aplicarFalla", () => {
  const AHORA = 5_000_000;

  it("reintentable: sigue pendiente, suma un intento y agenda con backoff", () => {
    const i = item({ tipo: "escaneo", intentos: 1 });
    const r = aplicarFalla(i, "reintentable", "red", AHORA);
    expect(r.estado).toBe("pendiente");
    expect(r.intentos).toBe(2);
    expect(r.proximoIntento).toBe(AHORA + backoffMs(2));
    expect(r.errorMotivo).toBe("red");
  });

  it("permanente: pasa a error con motivo y sin reintento programado", () => {
    const i = item({ tipo: "escaneo", intentos: 3, proximoIntento: AHORA });
    const r = aplicarFalla(i, "permanente", "sin_turno_abierto", AHORA);
    expect(r.estado).toBe("error");
    expect(r.errorMotivo).toBe("sin_turno_abierto");
    expect(r.proximoIntento).toBeNull();
    expect(r.intentos).toBe(4);
  });

  it("no muta el item recibido", () => {
    const i = item({ tipo: "escaneo" });
    const copia = structuredClone(i);
    aplicarFalla(i, "reintentable", "x", AHORA);
    expect(i).toEqual(copia);
  });

  it("tras muchas fallas el backoff queda en el maximo de 5 min", () => {
    const i = item({ tipo: "escaneo", intentos: 40 });
    const r = aplicarFalla(i, "reintentable", "x", AHORA);
    expect(r.proximoIntento).toBe(AHORA + BACKOFF_MAX_MS);
  });
});

describe("resumenCola (R6.6)", () => {
  it("cuenta pendientes (incluye enviando) y errores por separado", () => {
    const items = [
      item({ tipo: "escaneo" }),
      item({ tipo: "escaneo", estado: "enviando" }),
      item({ tipo: "novedad", estado: "error", errorMotivo: "x" }),
      item({ tipo: "fichaje", estado: "error", errorMotivo: "y" }),
    ];
    const r = resumenCola(items);
    expect(r.pendientes).toBe(2);
    expect(r.errores).toBe(2);
    expect(r.total).toBe(4);
  });

  it("cola vacia", () => {
    expect(resumenCola([])).toEqual({
      pendientes: 0,
      errores: 0,
      total: 0,
      proximoIntento: null,
    });
  });

  it("informa el proximo reintento mas cercano entre los pendientes", () => {
    const items = [
      item({ tipo: "escaneo", proximoIntento: 900 }),
      item({ tipo: "escaneo", proximoIntento: 400 }),
      item({ tipo: "escaneo", proximoIntento: null }),
      item({ tipo: "escaneo", estado: "error", proximoIntento: 100 }),
    ];
    expect(resumenCola(items).proximoIntento).toBe(400);
  });
});

describe("bloqueaGps: un egreso en cola bloquea nuevas capturas (R3.5)", () => {
  const egreso = (extra: Partial<ItemCola> = {}) =>
    item({
      tipo: "fichaje",
      payload: {
        objetivoId: "obj-1",
        tipo: "egreso",
        lat: 0,
        lng: 0,
        precisionM: 5,
      },
      ...extra,
    } as Partial<ItemCola> & Pick<ItemCola, "tipo">);

  it("sin fichajes en cola no bloquea", () => {
    expect(bloqueaGps([])).toBe(false);
    expect(bloqueaGps([item({ tipo: "escaneo" })])).toBe(false);
  });
  it("un egreso pendiente bloquea", () => {
    expect(bloqueaGps([egreso()])).toBe(true);
  });
  it("un egreso que se esta enviando bloquea", () => {
    expect(bloqueaGps([egreso({ estado: "enviando" })])).toBe(true);
  });
  it("un ingreso en cola no bloquea", () => {
    expect(bloqueaGps([item({ tipo: "fichaje" })])).toBe(false);
  });
  it("un egreso rechazado (error) no bloquea: el turno sigue abierto en el servidor", () => {
    expect(bloqueaGps([egreso({ estado: "error" })])).toBe(false);
  });
  it("ingreso posterior al egreso reabre la captura", () => {
    const e = egreso({ creadoSeq: 1 });
    const i = item({ tipo: "fichaje", creadoSeq: 2 });
    expect(bloqueaGps([e, i])).toBe(false);
  });
  it("un ingreso seguido de un egreso bloquea (orden FIFO, no el de la lista)", () => {
    const i = item({ tipo: "fichaje", creadoSeq: 1 });
    const e = egreso({ creadoSeq: 2 });
    expect(bloqueaGps([e, i])).toBe(true);
  });
});

describe("turnoLocal: turno conocido + fichajes en cola", () => {
  const base = { objetivoId: "obj-1", desde: "2026-01-10T08:00:00.000Z" };
  const fich = (
    tipo: "ingreso" | "egreso",
    seq: number,
    extra: Partial<ItemCola> = {},
    objetivoId = "obj-1",
  ) =>
    item({
      tipo: "fichaje",
      creadoSeq: seq,
      dispositivoEn: `2026-01-10T1${seq}:00:00.000Z`,
      payload: { objetivoId, tipo, lat: 0, lng: 0, precisionM: 1 },
      ...extra,
    } as Partial<ItemCola> & Pick<ItemCola, "tipo">);

  it("sin cola devuelve el turno base", () => {
    expect(turnoLocal(base, [])).toEqual(base);
    expect(turnoLocal(null, [])).toBeNull();
  });
  it("un egreso en cola cierra el turno local", () => {
    expect(turnoLocal(base, [fich("egreso", 1)])).toBeNull();
  });
  it("un ingreso en cola abre el turno local con su hora de dispositivo", () => {
    const i = fich("ingreso", 1);
    expect(turnoLocal(null, [i])).toEqual({
      objetivoId: "obj-1",
      desde: i.dispositivoEn,
    });
  });
  it("aplica los fichajes en orden FIFO", () => {
    const items = [
      fich("ingreso", 3, {}, "obj-2"),
      fich("egreso", 1),
      fich("ingreso", 2),
      fich("egreso", 4, {}, "obj-2"),
    ];
    expect(turnoLocal(base, items)).toBeNull();
    expect(turnoLocal(base, items.slice(0, 3))).toEqual({
      objetivoId: "obj-2",
      desde: items[0].dispositivoEn,
    });
  });
  it("ignora fichajes en error y otros tipos de item", () => {
    const rechazado = fich("egreso", 1, { estado: "error" });
    expect(
      turnoLocal(base, [rechazado, item({ tipo: "escaneo", creadoSeq: 2 })]),
    ).toEqual(base);
  });
});
