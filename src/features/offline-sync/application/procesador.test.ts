// @vitest-environment node
import "fake-indexeddb/auto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { BACKOFF_BASE_MS, backoffMs, type ItemCola } from "../domain/cola";
import {
  abrirAlmacen,
  type Almacen,
  type NuevaOperacion,
} from "../infrastructure/almacen-idb";
import {
  crearCandadoMemoria,
  crearCandadoWebLocks,
  procesarCola,
  type Transporte,
} from "./procesador";

let contador = 0;
const abiertos: Almacen[] = [];
async function nuevoAlmacen(nombre = `proc-${++contador}`) {
  const a = await abrirAlmacen({ nombre, usuarioId: "u1" });
  abiertos.push(a);
  return a;
}
afterEach(() => {
  abiertos.splice(0).forEach((a) => a.cerrar());
});

const op = (token: string): NuevaOperacion => ({
  tipo: "escaneo",
  dispositivoEn: "2026-01-10T12:00:00.000Z",
  payload: {
    qrToken: token,
    rondaEjecucionId: null,
    lat: 0,
    lng: 0,
    precisionM: 5,
  },
});
const tokenDe = (i: ItemCola) =>
  i.tipo === "escaneo" ? i.payload.qrToken : i.tipo;

const OK = { ok: true } as const;
const PERMANENTE = {
  ok: false,
  clase: "permanente",
  motivo: "sin_turno",
} as const;
const RED = { ok: false, clase: "reintentable", motivo: "red" } as const;

describe("procesarCola: orden y borrado tras ack (R6.3, R6.7)", () => {
  it("envia en orden FIFO de captura y vacia la cola tras los ack", async () => {
    const a = await nuevoAlmacen();
    for (const t of ["a", "b", "c"]) await a.encolar(op(t));
    const enviados: string[] = [];
    const transporte: Transporte = async (item) => {
      enviados.push(tokenDe(item));
      return OK;
    };
    const r = await procesarCola({
      almacen: a,
      transporte,
      candado: crearCandadoMemoria(),
    });
    expect(enviados).toEqual(["a", "b", "c"]);
    expect(await a.listar()).toEqual([]);
    expect(r).toMatchObject({ omitido: false, enviados: 3, errores: 0 });
  });

  it("el item sigue en la cola (marcado enviando) mientras el servidor no confirma", async () => {
    const a = await nuevoAlmacen();
    const item = await a.encolar(op("a"));
    let durante: ItemCola | undefined;
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        durante = await a.obtener(i.id);
        return OK;
      },
    });
    expect(durante).toMatchObject({ id: item.id, estado: "enviando" });
    expect(await a.obtener(item.id)).toBeUndefined();
  });

  it("si el transporte lanza (se corta la conexion a mitad), el item NO se pierde", async () => {
    const a = await nuevoAlmacen();
    const item = await a.encolar(op("a"));
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      ahora: () => 1_000,
      transporte: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const queda = await a.obtener(item.id);
    expect(queda).toMatchObject({
      estado: "pendiente",
      intentos: 1,
      proximoIntento: 1_000 + backoffMs(1),
    });
  });

  it("un item que quedo 'enviando' por un cierre abrupto se recupera y se envia", async () => {
    const a = await nuevoAlmacen();
    const item = await a.encolar(op("a"));
    await a.actualizar({ ...item, estado: "enviando" });
    const enviados: string[] = [];
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        enviados.push(i.id);
        return OK;
      },
    });
    expect(enviados).toEqual([item.id]);
    expect(await a.listar()).toEqual([]);
  });

  it("pasa al transporte la hora de envio del reloj del dispositivo", async () => {
    const a = await nuevoAlmacen();
    await a.encolar(op("a"));
    let enviadoEn = "";
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      ahora: () => Date.parse("2026-01-10T15:30:00.000Z"),
      transporte: async (_i, ctx) => {
        enviadoEn = ctx.enviadoEn;
        return OK;
      },
    });
    expect(enviadoEn).toBe("2026-01-10T15:30:00.000Z");
  });
});

describe("procesarCola: errores (R6.5)", () => {
  it("un 4xx permanente en el medio no bloquea al resto y queda visible con su motivo", async () => {
    const a = await nuevoAlmacen();
    const [i1, i2, i3] = [
      await a.encolar(op("a")),
      await a.encolar(op("roto")),
      await a.encolar(op("c")),
    ];
    const enviados: string[] = [];
    const r = await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        enviados.push(tokenDe(i));
        return tokenDe(i) === "roto" ? PERMANENTE : OK;
      },
    });
    expect(enviados).toEqual(["a", "roto", "c"]);
    expect(await a.obtener(i1.id)).toBeUndefined();
    expect(await a.obtener(i3.id)).toBeUndefined();
    expect(await a.obtener(i2.id)).toMatchObject({
      estado: "error",
      errorMotivo: "sin_turno",
      proximoIntento: null,
    });
    expect(r).toMatchObject({ enviados: 2, errores: 1 });
  });

  it("un item en error no se vuelve a enviar en pasadas posteriores", async () => {
    const a = await nuevoAlmacen();
    await a.encolar(op("roto"));
    const transporte = vi.fn<Transporte>(async () => PERMANENTE);
    const candado = crearCandadoMemoria();
    await procesarCola({ almacen: a, candado, transporte });
    await procesarCola({ almacen: a, candado, transporte });
    expect(transporte).toHaveBeenCalledTimes(1);
  });

  it("una falla de red reintenta con backoff y conserva el orden: no manda los siguientes", async () => {
    const a = await nuevoAlmacen();
    const primero = await a.encolar(op("a"));
    await a.encolar(op("b"));
    const enviados: string[] = [];
    const r = await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      ahora: () => 10_000,
      transporte: async (i) => {
        enviados.push(tokenDe(i));
        return RED;
      },
    });
    expect(enviados).toEqual(["a"]);
    expect((await a.listar()).length).toBe(2);
    expect(await a.obtener(primero.id)).toMatchObject({
      estado: "pendiente",
      intentos: 1,
      proximoIntento: 10_000 + BACKOFF_BASE_MS,
    });
    expect(r.esperaHasta).toBe(10_000 + BACKOFF_BASE_MS);
    // Un fallo transitorio no es un error visible: sigue en la cola.
    expect(r).toMatchObject({ enviados: 0, errores: 0 });
  });

  it("antes de que venza el backoff no se reintenta; despues si, y avanza la cola", async () => {
    const a = await nuevoAlmacen();
    await a.encolar(op("a"));
    await a.encolar(op("b"));
    let reloj = 10_000;
    let falla = true;
    const enviados: string[] = [];
    const transporte: Transporte = async (i) => {
      enviados.push(tokenDe(i));
      return falla ? RED : OK;
    };
    const candado = crearCandadoMemoria();
    await procesarCola({ almacen: a, candado, transporte, ahora: () => reloj });
    reloj += BACKOFF_BASE_MS - 1;
    await procesarCola({ almacen: a, candado, transporte, ahora: () => reloj });
    expect(enviados).toEqual(["a"]);
    falla = false;
    reloj += 1;
    await procesarCola({ almacen: a, candado, transporte, ahora: () => reloj });
    expect(enviados).toEqual(["a", "a", "b"]);
    expect(await a.listar()).toEqual([]);
  });

  it("el backoff crece con cada falla consecutiva", async () => {
    const a = await nuevoAlmacen();
    const item = await a.encolar(op("a"));
    let reloj = 0;
    const candado = crearCandadoMemoria();
    const proximos: number[] = [];
    for (let i = 0; i < 4; i++) {
      await procesarCola({
        almacen: a,
        candado,
        ahora: () => reloj,
        transporte: async () => RED,
      });
      const actual = (await a.obtener(item.id))!;
      proximos.push(actual.proximoIntento! - reloj);
      reloj = actual.proximoIntento!;
    }
    expect(proximos).toEqual([2_000, 4_000, 8_000, 16_000]);
  });

  it("un adjunto de una novedad rechazada pasa a error sin intentar subirlo", async () => {
    const a = await nuevoAlmacen();
    const [nov, adj] = await a.encolarLote(
      [
        {
          tipo: "novedad",
          id: "44444444-4444-4444-8444-444444444444",
          dispositivoEn: "2026-01-10T12:00:00.000Z",
          payload: {
            objetivoId: "o",
            tipoId: "t",
            texto: "x",
            adjuntosDeclarados: 1,
            lat: null,
            lng: null,
            precisionM: null,
          },
        },
        {
          tipo: "adjunto",
          dispositivoEn: "2026-01-10T12:00:00.000Z",
          payload: {
            novedadId: "44444444-4444-4444-8444-444444444444",
            empresaId: "e",
          },
        },
      ],
      { 1: new Blob(["f"], { type: "image/jpeg" }) },
    );
    const tipos: string[] = [];
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        tipos.push(i.tipo);
        return i.tipo === "novedad"
          ? { ok: false, clase: "permanente", motivo: "foto_requerida" }
          : OK;
      },
    });
    expect(tipos).toEqual(["novedad"]);
    expect(await a.obtener(nov.id)).toMatchObject({ estado: "error" });
    expect(await a.obtener(adj.id)).toMatchObject({
      estado: "error",
      errorMotivo: "novedad_rechazada",
    });
  });
});

describe("procesarCola: adjuntos de novedades distintas", () => {
  it("la foto de una novedad aceptada se sube aunque otra novedad haya sido rechazada", async () => {
    const a = await nuevoAlmacen();
    const base = {
      dispositivoEn: "2026-01-10T12:00:00.000Z",
    };
    const payloadNovedad = {
      objetivoId: "o",
      tipoId: "t",
      texto: "x",
      adjuntosDeclarados: 1,
      lat: null,
      lng: null,
      precisionM: null,
    };
    const MALA = "55555555-5555-4555-8555-555555555555";
    const BUENA = "66666666-6666-4666-8666-666666666666";
    const items = await a.encolarLote(
      [
        { ...base, tipo: "novedad", id: MALA, payload: payloadNovedad },
        { ...base, tipo: "novedad", id: BUENA, payload: payloadNovedad },
        {
          ...base,
          tipo: "adjunto",
          payload: { novedadId: BUENA, empresaId: "e" },
        },
      ],
      { 2: new Blob(["f"], { type: "image/jpeg" }) },
    );
    const enviados: string[] = [];
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        enviados.push(i.id);
        return i.id === MALA
          ? { ok: false, clase: "permanente", motivo: "tipo_inactivo" }
          : OK;
      },
    });
    expect(enviados).toContain(items[2].id);
    expect(await a.obtener(items[2].id)).toBeUndefined();
  });
});

describe("procesarCola: dos pestanas (Web Locks) sin duplicados (R6.4)", () => {
  it("dos pasadas simultaneas sobre la misma cola envian cada item una sola vez", async () => {
    const nombre = `proc-multi-${++contador}`;
    const tab1 = await nuevoAlmacen(nombre);
    const tab2 = await nuevoAlmacen(nombre);
    for (const t of ["a", "b", "c", "d"]) await tab1.encolar(op(t));
    const candado = crearCandadoMemoria(); // los locks son por origen: se comparten
    const veces = new Map<string, number>();
    const transporte: Transporte = async (i) => {
      veces.set(i.id, (veces.get(i.id) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, 5)); // la red tarda
      return OK;
    };
    const [r1, r2] = await Promise.all([
      procesarCola({ almacen: tab1, candado, transporte }),
      procesarCola({ almacen: tab2, candado, transporte }),
    ]);
    expect([...veces.values()]).toEqual([1, 1, 1, 1]);
    expect([r1.omitido, r2.omitido].sort()).toEqual([false, true]);
    expect(await tab1.listar()).toEqual([]);
  });

  it("al liberarse el lock una pasada posterior si procesa", async () => {
    const a = await nuevoAlmacen();
    await a.encolar(op("a"));
    const candado = crearCandadoMemoria();
    const transporte = vi.fn<Transporte>(async () => OK);
    await procesarCola({ almacen: a, candado, transporte });
    await a.encolar(op("b"));
    const r = await procesarCola({ almacen: a, candado, transporte });
    expect(r.omitido).toBe(false);
    expect(transporte).toHaveBeenCalledTimes(2);
  });

  it("el lock se libera aunque el transporte explote", async () => {
    const a = await nuevoAlmacen();
    await a.encolar(op("a"));
    const candado = crearCandadoMemoria();
    await procesarCola({
      almacen: a,
      candado,
      transporte: async () => {
        throw new Error("boom");
      },
    });
    const r = await procesarCola({
      almacen: a,
      candado,
      ahora: () => Date.now() + 10 * 60_000,
      transporte: async () => OK,
    });
    expect(r.omitido).toBe(false);
    expect(await a.listar()).toEqual([]);
  });
});

describe("crearCandadoWebLocks (navigator.locks)", () => {
  function locksFalsos() {
    const tomados = new Set<string>();
    return {
      tomados,
      request: vi.fn(
        async (
          nombre: string,
          opciones: { ifAvailable?: boolean },
          cb: (lock: object | null) => Promise<unknown>,
        ) => {
          if (tomados.has(nombre)) {
            return opciones.ifAvailable ? cb(null) : undefined;
          }
          tomados.add(nombre);
          try {
            return await cb({ name: nombre });
          } finally {
            tomados.delete(nombre);
          }
        },
      ),
    };
  }

  it("usa ifAvailable: si otra pestana tiene el lock, no espera ni ejecuta", async () => {
    const locks = locksFalsos();
    const candado = crearCandadoWebLocks("cola-x", locks);
    let liberar!: () => void;
    const bloqueo = new Promise<void>((r) => (liberar = r));
    const dentro = candado(async () => {
      await bloqueo;
      return 1;
    });
    await new Promise((r) => setTimeout(r, 0));
    const segundo = await candado(async () => 2);
    expect(segundo).toEqual({ ejecutado: false });
    liberar();
    expect(await dentro).toEqual({ ejecutado: true, valor: 1 });
    expect(locks.request).toHaveBeenCalledWith(
      "cola-x",
      { ifAvailable: true },
      expect.any(Function),
    );
  });

  it("sin Web Locks (navegador viejo) ejecuta igual: la idempotencia del servidor cubre", async () => {
    const candado = crearCandadoWebLocks("cola-x", undefined);
    expect(await candado(async () => 7)).toEqual({ ejecutado: true, valor: 7 });
  });
});

describe("procesarCola: notificaciones", () => {
  it("avisa cada ack con el resultado del servidor y cada falla con su clase", async () => {
    const a = await nuevoAlmacen();
    const ok = await a.encolar(op("ok"));
    const roto = await a.encolar(op("roto"));
    const alConfirmar = vi.fn();
    const alFallar = vi.fn();
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      alConfirmar,
      alFallar,
      transporte: async (i) =>
        tokenDe(i) === "ok"
          ? { ok: true, resultado: { valido: true } }
          : PERMANENTE,
    });
    expect(alConfirmar).toHaveBeenCalledWith(
      expect.objectContaining({ id: ok.id }),
      { valido: true },
    );
    expect(alFallar).toHaveBeenCalledWith(
      expect.objectContaining({ id: roto.id }),
      "permanente",
      "sin_turno",
    );
  });
});

describe("procesarCola: dispositivo compartido (cola por usuario)", () => {
  async function dosUsuarios() {
    const nombre = `proc-${++contador}`;
    const a = await abrirAlmacen({ nombre, usuarioId: "user-a" });
    const b = await abrirAlmacen({ nombre, usuarioId: "user-b" });
    abiertos.push(a, b);
    return { a, b };
  }

  it("la pasada de B nunca envia los items de A", async () => {
    const { a, b } = await dosUsuarios();
    const deA = await a.encolar(op("de-a"));
    await b.encolar(op("de-b"));
    const enviados: string[] = [];
    await procesarCola({
      almacen: b,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        enviados.push(tokenDe(i));
        return OK;
      },
    });
    expect(enviados).toEqual(["de-b"]);
    expect(await a.obtener(deA.id)).toMatchObject({ estado: "pendiente" });
  });

  it("un reintento pendiente de A no bloquea el FIFO de B", async () => {
    const { a, b } = await dosUsuarios();
    const deA = await a.encolar(op("de-a"));
    await a.actualizar({ ...deA, proximoIntento: 9_999_999_999_999 });
    await b.encolar(op("de-b"));
    const enviados: string[] = [];
    const r = await procesarCola({
      almacen: b,
      candado: crearCandadoMemoria(),
      transporte: async (i) => {
        enviados.push(tokenDe(i));
        return OK;
      },
    });
    expect(enviados).toEqual(["de-b"]);
    expect(r.esperaHasta).toBeNull();
  });

  it("la recuperacion de items 'enviando' no toca los de otro usuario", async () => {
    const { a, b } = await dosUsuarios();
    const deA = await a.encolar(op("de-a"));
    await a.actualizar({ ...deA, estado: "enviando" });
    await procesarCola({
      almacen: b,
      candado: crearCandadoMemoria(),
      transporte: async () => OK,
    });
    expect((await a.obtener(deA.id))?.estado).toBe("enviando");
  });

  it("si la sesion actual ya no es la del dueno, no se envia nada (ni se pierde nada)", async () => {
    const a = await nuevoAlmacen();
    const item = await a.encolar(op("x"));
    const transporte = vi.fn(async () => OK);
    const r = await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      sesionVigente: () => false,
      transporte,
    });
    expect(transporte).not.toHaveBeenCalled();
    expect(r).toMatchObject({ enviados: 0, errores: 0, esperaHasta: null });
    expect(await a.obtener(item.id)).toMatchObject({
      estado: "pendiente",
      intentos: 0,
    });
  });

  it("la sesion se vuelve a comprobar antes de CADA envio (cambia a mitad de la pasada)", async () => {
    const a = await nuevoAlmacen();
    for (const t of ["1", "2", "3"]) await a.encolar(op(t));
    const enviados: string[] = [];
    let vigente = true;
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      sesionVigente: () => vigente,
      transporte: async (i) => {
        enviados.push(tokenDe(i));
        vigente = false; // otro usuario inicia sesion en otra pestana
        return OK;
      },
    });
    expect(enviados).toEqual(["1"]);
    expect((await a.listar()).map(tokenDe)).toEqual(["2", "3"]);
  });

  it("con sesion vigente envia normalmente", async () => {
    const a = await nuevoAlmacen();
    await a.encolar(op("x"));
    const transporte = vi.fn(async () => OK);
    await procesarCola({
      almacen: a,
      candado: crearCandadoMemoria(),
      sesionVigente: () => true,
      transporte,
    });
    expect(transporte).toHaveBeenCalledTimes(1);
  });
});
