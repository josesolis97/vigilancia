// @vitest-environment node
import "fake-indexeddb/auto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { bloqueaGps, turnoLocal } from "../domain/cola";
import { abrirAlmacen, type Almacen } from "../infrastructure/almacen-idb";
import { crearColaCliente, type EntornoCola } from "./cola-cliente";
import { crearCandadoMemoria, type Transporte } from "./procesador";

let contador = 0;
const abiertos: Almacen[] = [];
async function nuevoAlmacen() {
  const a = await abrirAlmacen({ nombre: `cc-${++contador}`, usuarioId: "u1" });
  abiertos.push(a);
  return a;
}
afterEach(() => abiertos.splice(0).forEach((a) => a.cerrar()));

function entornoFalso(enLinea = true) {
  const ventana = new EventTarget();
  const documento = Object.assign(new EventTarget(), {
    visibilityState: "visible" as "visible" | "hidden",
  });
  const mensajes: unknown[] = [];
  const canal = new EventTarget();
  const timers: { fn: () => void; ms: number; id: number }[] = [];
  let id = 0;
  const entorno: EntornoCola & {
    ventana: EventTarget;
    documento: typeof documento;
  } = {
    ventana,
    documento,
    enLinea: () => estado.enLinea,
    setInterval: ((fn: () => void, ms: number) => {
      timers.push({ fn, ms, id: ++id });
      return id;
    }) as unknown as typeof setInterval,
    clearInterval: ((i: number) => {
      const k = timers.findIndex((t) => t.id === i);
      if (k >= 0) timers.splice(k, 1);
    }) as unknown as typeof clearInterval,
    setTimeout: ((fn: () => void, ms: number) => {
      timers.push({ fn, ms, id: ++id });
      return id;
    }) as unknown as typeof setTimeout,
    clearTimeout: ((i: number) => {
      const k = timers.findIndex((t) => t.id === i);
      if (k >= 0) timers.splice(k, 1);
    }) as unknown as typeof clearTimeout,
    canal: {
      postMessage: (m) => mensajes.push(m),
      addEventListener: (_t, fn) =>
        canal.addEventListener("message", (e) =>
          fn({ data: (e as MessageEvent).data }),
        ),
      close: () => {},
    },
  };
  const estado = { enLinea };
  return { entorno, estado, ventana, documento, timers, mensajes, canal };
}

const OK = { ok: true } as const;

async function armar(opts: {
  transporte?: Transporte;
  enLinea?: boolean;
  ahora?: () => number;
  alConfirmar?: (item: unknown, resultado: unknown) => void;
}) {
  const almacen = await nuevoAlmacen();
  const f = entornoFalso(opts.enLinea ?? true);
  const cola = crearColaCliente({
    almacen,
    transporte: opts.transporte ?? (async () => OK),
    candado: crearCandadoMemoria(),
    entorno: f.entorno,
    ahora: opts.ahora ?? Date.now,
    alConfirmar: opts.alConfirmar as never,
  });
  return { cola, almacen, ...f };
}

const fich = {
  objetivoId: "obj",
  tipo: "ingreso" as const,
  lat: -34.6,
  lng: -58.4,
  precisionM: 9,
};
const esc = {
  qrToken: "tok",
  rondaEjecucionId: "ron",
  lat: 0,
  lng: 0,
  precisionM: 5,
};

describe("encolar", () => {
  it("encolarFichaje guarda el payload con la hora del dispositivo y notifica el estado", async () => {
    const { cola } = await armar({
      ahora: () => Date.parse("2026-02-01T10:00:00.000Z"),
    });
    const escuchas: number[] = [];
    cola.suscribir((e) => escuchas.push(e.resumen.pendientes));
    const item = await cola.encolarFichaje(fich);
    expect(item).toMatchObject({
      tipo: "fichaje",
      dispositivoEn: "2026-02-01T10:00:00.000Z",
      payload: fich,
    });
    expect(cola.estado().items).toHaveLength(1);
    expect(cola.estado().resumen.pendientes).toBe(1);
    expect(escuchas.at(-1)).toBe(1);
  });

  it("3 escaneos offline = 3 items con UUID distintos y sin intento de envio", async () => {
    const transporte = vi.fn<Transporte>(async () => OK);
    const { cola } = await armar({ transporte, enLinea: false });
    for (const t of ["a", "b", "c"]) {
      await cola.encolarEscaneo({ ...esc, qrToken: t });
    }
    const ids = cola.estado().items.map((i) => i.id);
    expect(new Set(ids).size).toBe(3);
    expect(transporte).not.toHaveBeenCalled();
  });

  it("el id explicito se respeta y un doble toque no duplica", async () => {
    const { cola } = await armar({ enLinea: false });
    const id = "11111111-1111-4111-8111-111111111111";
    await cola.encolarEscaneo({ ...esc, id });
    await cola.encolarEscaneo({ ...esc, id });
    expect(cola.estado().items).toHaveLength(1);
    expect(cola.estado().items[0].id).toBe(id);
  });

  it("encolarNovedad guarda la novedad y UNA foto por blob, en orden, con los blobs persistidos", async () => {
    const { cola, almacen } = await armar({ enLinea: false });
    const f1 = new Blob(["uno"], { type: "image/jpeg" });
    const f2 = new Blob(["dos"], { type: "image/jpeg" });
    const r = await cola.encolarNovedad(
      {
        objetivoId: "obj",
        tipoId: "tipo",
        texto: "Algo paso",
        posicion: { lat: 1, lng: 2, precisionM: 8 },
        empresaId: "emp",
      },
      [f1, f2],
    );
    expect(r.novedad).toMatchObject({
      tipo: "novedad",
      payload: {
        objetivoId: "obj",
        tipoId: "tipo",
        texto: "Algo paso",
        adjuntosDeclarados: 2,
        lat: 1,
        lng: 2,
        precisionM: 8,
      },
    });
    expect(r.adjuntos).toHaveLength(2);
    for (const a of r.adjuntos) {
      expect(a).toMatchObject({
        tipo: "adjunto",
        payload: { novedadId: r.novedad.id, empresaId: "emp" },
      });
      expect((await almacen.leerBlob(a.id))?.size).toBe(3);
    }
    const seqs = [r.novedad, ...r.adjuntos].map((i) => i.creadoSeq);
    expect(seqs).toEqual([...seqs].sort((p, q) => p - q));
  });

  it("encolarNovedad sin ubicacion deja lat/lng nulos y sin fotos no crea adjuntos", async () => {
    const { cola } = await armar({ enLinea: false });
    const r = await cola.encolarNovedad(
      {
        objetivoId: "obj",
        tipoId: "t",
        texto: "x",
        posicion: null,
        empresaId: "emp",
      },
      [],
    );
    expect(r.adjuntos).toEqual([]);
    expect(r.novedad.payload).toMatchObject({
      adjuntosDeclarados: 0,
      lat: null,
      lng: null,
      precisionM: null,
    });
  });

  it("reenviar la misma novedad (mismo id) no agrega fotos de nuevo", async () => {
    const { cola } = await armar({ enLinea: false });
    const datos = {
      id: "22222222-2222-4222-8222-222222222222",
      objetivoId: "obj",
      tipoId: "t",
      texto: "x",
      posicion: null,
      empresaId: "emp",
    };
    const foto = new Blob(["f"], { type: "image/jpeg" });
    await cola.encolarNovedad(datos, [foto]);
    await cola.encolarNovedad(datos, [foto]);
    expect(cola.estado().items).toHaveLength(2);
  });
});

describe("cargar", () => {
  it("trae al estado lo que ya estaba en IndexedDB (app reabierta con cola pendiente)", async () => {
    const { cola, almacen } = await armar({ enLinea: false });
    await almacen.encolar({
      tipo: "fichaje",
      dispositivoEn: "2026-01-01T00:00:00.000Z",
      payload: fich,
    });
    expect(cola.estado().items).toHaveLength(0);
    await cola.cargar();
    expect(cola.estado().items).toHaveLength(1);
    expect(cola.estado().resumen.pendientes).toBe(1);
  });
});

describe("sincronizar", () => {
  it("envia la cola, la vacia tras el ack y notifica", async () => {
    const enviados: string[] = [];
    const { cola } = await armar({
      transporte: async (i) => {
        enviados.push(i.tipo);
        return OK;
      },
    });
    await cola.encolarFichaje(fich);
    await cola.encolarEscaneo(esc);
    const r = await cola.sincronizar();
    expect(enviados).toEqual(["fichaje", "escaneo"]);
    expect(r.enviados).toBe(2);
    expect(cola.estado().items).toEqual([]);
    expect(cola.estado().sincronizando).toBe(false);
  });

  it("marca sincronizando mientras corre y guarda la hora de la ultima sincronizacion", async () => {
    let liberar!: () => void;
    const espera = new Promise<void>((r) => (liberar = r));
    const { cola } = await armar({
      ahora: () => 123_456,
      transporte: async () => {
        await espera;
        return OK;
      },
    });
    await cola.encolarEscaneo(esc);
    const visto: boolean[] = [];
    cola.suscribir((e) => visto.push(e.sincronizando));
    const p = cola.sincronizar();
    await new Promise((r) => setTimeout(r, 10));
    expect(cola.estado().sincronizando).toBe(true);
    liberar();
    await p;
    expect(visto).toContain(true);
    expect(cola.estado().sincronizando).toBe(false);
    expect(cola.estado().ultimaSync).toBe(123_456);
  });

  it("dos llamadas simultaneas comparten la pasada (un solo envio por item)", async () => {
    const transporte = vi.fn<Transporte>(async () => OK);
    const { cola } = await armar({ transporte });
    await cola.encolarEscaneo(esc);
    await Promise.all([cola.sincronizar(), cola.sincronizar()]);
    expect(transporte).toHaveBeenCalledTimes(1);
  });

  it("sin conexion no intenta enviar", async () => {
    const transporte = vi.fn<Transporte>(async () => OK);
    const { cola } = await armar({ transporte, enLinea: false });
    await cola.encolarEscaneo(esc);
    const r = await cola.sincronizar();
    expect(transporte).not.toHaveBeenCalled();
    expect(r.enviados).toBe(0);
    expect(cola.estado().items).toHaveLength(1);
  });

  it("un error permanente queda visible en errores y no bloquea al resto", async () => {
    const { cola } = await armar({
      transporte: async (i) =>
        i.tipo === "fichaje"
          ? { ok: false, clase: "permanente", motivo: "turno_ya_abierto" }
          : OK,
    });
    await cola.encolarFichaje(fich);
    await cola.encolarEscaneo(esc);
    await cola.sincronizar();
    const e = cola.estado();
    expect(e.resumen).toMatchObject({ errores: 1, pendientes: 0 });
    expect(e.items[0]).toMatchObject({
      estado: "error",
      errorMotivo: "turno_ya_abierto",
    });
  });

  it("avisa cada ack con el resultado del servidor", async () => {
    const alConfirmar = vi.fn();
    const { cola } = await armar({
      alConfirmar,
      transporte: async () => ({ ok: true, resultado: { valido: true } }),
    });
    await cola.encolarEscaneo(esc);
    await cola.sincronizar();
    expect(alConfirmar).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: "escaneo" }),
      { valido: true },
    );
  });
});

describe("enviarYEsperar (respuesta en vivo para la UI)", () => {
  it("online: encola, envia y devuelve el resultado confirmado", async () => {
    const { cola } = await armar({
      transporte: async () => ({ ok: true, resultado: { valido: true } }),
    });
    const item = await cola.encolarEscaneo(esc);
    const d = await cola.enviarYEsperar(item.id);
    expect(d).toEqual({ tipo: "confirmado", resultado: { valido: true } });
    expect(cola.estado().items).toEqual([]);
  });

  it("offline: queda pendiente sin esperar nada", async () => {
    const { cola } = await armar({ enLinea: false });
    const item = await cola.encolarEscaneo(esc);
    expect(await cola.enviarYEsperar(item.id)).toEqual({ tipo: "pendiente" });
    expect(cola.estado().items).toHaveLength(1);
  });

  it("falla de red: pendiente (sigue en la cola con backoff)", async () => {
    const { cola } = await armar({
      transporte: async () => ({
        ok: false,
        clase: "reintentable",
        motivo: "red",
      }),
    });
    const item = await cola.encolarEscaneo(esc);
    expect(await cola.enviarYEsperar(item.id)).toEqual({ tipo: "pendiente" });
    expect(cola.estado().items[0]).toMatchObject({
      estado: "pendiente",
      intentos: 1,
    });
  });

  it("rechazo permanente en vivo: devuelve el motivo y descarta el item (el usuario ya lo vio)", async () => {
    const { cola } = await armar({
      transporte: async () => ({
        ok: false,
        clase: "permanente",
        motivo: "sin_turno_abierto",
      }),
    });
    const item = await cola.encolarFichaje({ ...fich, tipo: "egreso" });
    expect(await cola.enviarYEsperar(item.id)).toEqual({
      tipo: "rechazado",
      motivo: "sin_turno_abierto",
    });
    expect(cola.estado().items).toEqual([]);
  });

  it("rechazo en vivo de una novedad descarta tambien sus fotos", async () => {
    const { cola, almacen } = await armar({
      transporte: async () => ({
        ok: false,
        clase: "permanente",
        motivo: "foto_requerida",
      }),
    });
    const r = await cola.encolarNovedad(
      {
        objetivoId: "o",
        tipoId: "t",
        texto: "x",
        posicion: null,
        empresaId: "e",
      },
      [new Blob(["f"], { type: "image/jpeg" })],
    );
    const d = await cola.enviarYEsperar(r.novedad.id);
    expect(d).toMatchObject({ tipo: "rechazado" });
    expect(cola.estado().items).toEqual([]);
    expect(await almacen.leerBlob(r.adjuntos[0].id)).toBeUndefined();
  });

  it("espera a que termine una pasada en curso y luego envia el item nuevo", async () => {
    let liberar!: () => void;
    const espera = new Promise<void>((r) => (liberar = r));
    const enviados: string[] = [];
    const { cola } = await armar({
      transporte: async (i) => {
        enviados.push(i.id);
        if (enviados.length === 1) await espera;
        return OK;
      },
    });
    const a = await cola.encolarEscaneo(esc);
    const primera = cola.sincronizar();
    await new Promise((r) => setTimeout(r, 10));
    const b = await cola.encolarEscaneo({ ...esc, qrToken: "otro" });
    const desenlace = cola.enviarYEsperar(b.id);
    liberar();
    await primera;
    expect(await desenlace).toMatchObject({ tipo: "confirmado" });
    expect(enviados).toEqual([a.id, b.id]);
  });
});

describe("descartar y reintentar (errores visibles)", () => {
  const rechazo: Transporte = async () => ({
    ok: false,
    clase: "permanente",
    motivo: "x",
  });

  it("descartar quita un item en error y su blob", async () => {
    const { cola } = await armar({ transporte: rechazo });
    await cola.encolarFichaje(fich);
    await cola.sincronizar();
    const [roto] = cola.estado().items;
    expect(roto.estado).toBe("error");
    await cola.descartar(roto.id);
    expect(cola.estado().items).toEqual([]);
  });

  it("no se puede descartar un item pendiente (la cola no se descarta sin ack)", async () => {
    const { cola } = await armar({ enLinea: false });
    const item = await cola.encolarFichaje(fich);
    await cola.descartar(item.id);
    expect(cola.estado().items).toHaveLength(1);
  });

  it("reintentar devuelve un item en error a pendiente y lo envia", async () => {
    let modo: "falla" | "ok" = "falla";
    const { cola } = await armar({
      transporte: async () =>
        modo === "falla" ? { ok: false, clase: "permanente", motivo: "x" } : OK,
    });
    await cola.encolarFichaje(fich);
    await cola.sincronizar();
    const [roto] = cola.estado().items;
    modo = "ok";
    await cola.reintentar(roto.id);
    expect(cola.estado().items).toEqual([]);
  });
});

describe("reintentar: reinicia los intentos", () => {
  it("tras reintentar un item en error, una falla de red cuenta desde cero", async () => {
    let modo: "rechazo" | "red" = "rechazo";
    const { cola } = await armar({
      transporte: async () =>
        modo === "rechazo"
          ? { ok: false, clase: "permanente", motivo: "x" }
          : { ok: false, clase: "reintentable", motivo: "red" },
    });
    await cola.encolarFichaje(fich);
    await cola.sincronizar();
    const [roto] = cola.estado().items;
    expect(roto.intentos).toBe(1);
    modo = "red";
    await cola.reintentar(roto.id);
    expect(cola.estado().items[0]).toMatchObject({
      estado: "pendiente",
      intentos: 1,
      errorMotivo: "red",
    });
  });
});

describe("disparadores de sincronizacion (R6.3, R6.7)", () => {
  async function conCola() {
    const transporte = vi.fn<Transporte>(async () => OK);
    const ctx = await armar({ transporte, enLinea: false });
    await ctx.cola.encolarEscaneo(esc);
    const parar = ctx.cola.iniciar({ intervaloMs: 30_000 });
    // Deja que termine la pasada temprana (sin conexion no hace nada).
    await new Promise((r) => setTimeout(r, 30));
    return { ...ctx, transporte, parar };
  }
  const esperar = () => new Promise((r) => setTimeout(r, 30));

  it("al recuperar la conexion (evento online) sincroniza y actualiza online", async () => {
    const c = await conCola();
    expect(c.cola.estado().online).toBe(false);
    c.estado.enLinea = true;
    c.ventana.dispatchEvent(new Event("online"));
    await esperar();
    expect(c.transporte).toHaveBeenCalledTimes(1);
    expect(c.cola.estado().online).toBe(true);
    c.parar();
  });

  it("el evento offline marca sin conexion", async () => {
    const c = await conCola();
    c.estado.enLinea = true;
    c.ventana.dispatchEvent(new Event("online"));
    await esperar();
    c.estado.enLinea = false;
    c.ventana.dispatchEvent(new Event("offline"));
    await esperar();
    expect(c.cola.estado().online).toBe(false);
    c.parar();
  });

  it("al volver a primer plano (visibilitychange visible) sincroniza", async () => {
    const c = await conCola();
    c.estado.enLinea = true;
    c.documento.visibilityState = "visible";
    c.documento.dispatchEvent(new Event("visibilitychange"));
    await esperar();
    expect(c.transporte).toHaveBeenCalledTimes(1);
    c.parar();
  });

  it("no sincroniza al pasar a segundo plano (hidden)", async () => {
    const c = await conCola();
    c.estado.enLinea = true;
    c.documento.visibilityState = "hidden";
    c.documento.dispatchEvent(new Event("visibilitychange"));
    await esperar();
    expect(c.transporte).not.toHaveBeenCalled();
    c.parar();
  });

  it("el intervalo dispara una pasada periodica", async () => {
    const c = await conCola();
    c.estado.enLinea = true;
    const intervalo = c.timers.find((t) => t.ms === 30_000)!;
    expect(intervalo).toBeDefined();
    intervalo.fn();
    await esperar();
    expect(c.transporte).toHaveBeenCalledTimes(1);
    c.parar();
  });

  it("al iniciar hace una pasada temprana si hay conexion (iOS puede desalojar el storage)", async () => {
    const transporte = vi.fn<Transporte>(async () => OK);
    const c = await armar({ transporte, enLinea: true });
    await c.cola.encolarEscaneo(esc);
    const parar = c.cola.iniciar({ intervaloMs: 30_000 });
    await esperar();
    expect(transporte).toHaveBeenCalledTimes(1);
    parar();
  });

  it("agenda el proximo reintento segun el backoff del item", async () => {
    const t0 = 1_000_000;
    const c = await armar({
      ahora: () => t0,
      transporte: async () => ({
        ok: false,
        clase: "reintentable",
        motivo: "red",
      }),
    });
    await c.cola.encolarEscaneo(esc);
    const parar = c.cola.iniciar({ intervaloMs: 30_000 });
    await esperar();
    const reintento = c.timers.find((t) => t.ms !== 30_000);
    expect(reintento?.ms).toBe(2_000);
    parar();
  });

  it("parar quita los listeners y los timers", async () => {
    const c = await conCola();
    c.parar();
    expect(c.timers).toHaveLength(0);
    c.estado.enLinea = true;
    c.ventana.dispatchEvent(new Event("online"));
    await esperar();
    expect(c.transporte).not.toHaveBeenCalled();
  });

  it("un cambio avisado por otra pestana refresca el estado", async () => {
    const c = await conCola();
    await c.almacen.encolar({
      tipo: "escaneo",
      dispositivoEn: "2026-01-01T00:00:00.000Z",
      payload: esc,
    });
    expect(c.cola.estado().items).toHaveLength(1);
    c.canal.dispatchEvent(new MessageEvent("message", { data: "cambio" }));
    await esperar();
    expect(c.cola.estado().items).toHaveLength(2);
    c.parar();
  });

  it("un refresco motivado por otra pestana NO vuelve a avisar (evita el ping-pong)", async () => {
    const c = await conCola();
    const antes = c.mensajes.length;
    c.canal.dispatchEvent(new MessageEvent("message", { data: "cambio" }));
    await esperar();
    expect(c.mensajes.length).toBe(antes);
    c.parar();
  });

  it("despues de parar, un aviso de otra pestana ya no refresca", async () => {
    const c = await conCola();
    c.parar();
    await c.almacen.encolar({
      tipo: "escaneo",
      dispositivoEn: "2026-01-01T00:00:00.000Z",
      payload: esc,
    });
    c.canal.dispatchEvent(new MessageEvent("message", { data: "cambio" }));
    await esperar();
    expect(c.cola.estado().items).toHaveLength(1);
  });

  it("cada cambio local se avisa a las otras pestanas", async () => {
    const c = await armar({ enLinea: false });
    await c.cola.encolarEscaneo(esc);
    expect(c.mensajes.length).toBeGreaterThan(0);
  });
});

describe("dispositivo compartido: la cola de cada usuario es solo suya", () => {
  async function armarDos(transporteB?: Transporte, transporteA?: Transporte) {
    const nombre = `cc-${++contador}`;
    const almA = await abrirAlmacen({ nombre, usuarioId: "user-a" });
    const almB = await abrirAlmacen({ nombre, usuarioId: "user-b" });
    abiertos.push(almA, almB);
    const crear = (almacen: Almacen, transporte: Transporte) =>
      crearColaCliente({
        almacen,
        transporte,
        candado: crearCandadoMemoria(),
        entorno: entornoFalso(true).entorno,
      });
    return {
      a: crear(almA, transporteA ?? (async () => OK)),
      b: crear(almB, transporteB ?? (async () => OK)),
    };
  }

  it("B no ve en su estado, resumen ni errores lo que A dejo pendiente", async () => {
    const { a, b } = await armarDos(async () => ({
      ok: false,
      clase: "reintentable",
      motivo: "red",
    }));
    await a.encolarNovedad(
      {
        objetivoId: "obj",
        tipoId: "t",
        texto: "texto privado de A",
        posicion: null,
        empresaId: "e",
      },
      [new Blob(["foto-de-a"], { type: "image/jpeg" })],
    );
    await b.cargar();
    expect(b.estado().items).toEqual([]);
    expect(b.estado().resumen).toMatchObject({
      total: 0,
      pendientes: 0,
      errores: 0,
    });
    expect(JSON.stringify(b.estado())).not.toContain("texto privado de A");
  });

  it("sincronizar como B no envia nada de A", async () => {
    const enviados: string[] = [];
    const { a, b } = await armarDos(async (item) => {
      enviados.push(item.duenoId);
      return OK;
    });
    await a.encolarEscaneo({ ...esc, qrToken: "de-a" });
    await b.encolarEscaneo({ ...esc, qrToken: "de-b" });
    await b.sincronizar();
    expect(enviados).toEqual(["user-b"]);
    await a.cargar();
    expect(a.estado().items.map((i) => i.tipo)).toEqual(["escaneo"]);
  });

  it("el turno local y el gate de GPS de B no dependen del egreso o ingreso de A", async () => {
    const { a, b } = await armarDos();
    await a.encolarFichaje({ ...fich, tipo: "egreso" });
    await b.cargar();
    expect(bloqueaGps(b.estado().items)).toBe(false);
    expect(turnoLocal(null, b.estado().items)).toBeNull();
    await b.encolarFichaje({ ...fich, tipo: "ingreso" });
    expect(turnoLocal(null, b.estado().items)).toMatchObject({
      objetivoId: "obj",
    });
    // y a la inversa: el ingreso de B no abre turno para A
    await a.cargar();
    expect(bloqueaGps(a.estado().items)).toBe(true);
    expect(turnoLocal(null, a.estado().items)).toBeNull();
  });

  it("B no puede descartar ni reintentar un item en error de A", async () => {
    const { a, b } = await armarDos(undefined, async () => ({
      ok: false,
      clase: "permanente",
      motivo: "sin_turno",
    }));
    const item = await a.encolarEscaneo(esc);
    await a.sincronizar();
    expect(a.estado().items[0].estado).toBe("error");
    await b.descartar(item.id);
    await b.reintentar(item.id);
    await a.cargar();
    expect(a.estado().items[0]).toMatchObject({
      id: item.id,
      estado: "error",
      errorMotivo: "sin_turno",
    });
  });

  it("enviarYEsperar con el id de otro usuario queda pendiente y no envia su item", async () => {
    const transporte = vi.fn<Transporte>(async () => OK);
    const { a, b } = await armarDos(transporte);
    const deA = await a.encolarEscaneo(esc);
    const d = await b.enviarYEsperar(deA.id);
    expect(d).toEqual({ tipo: "pendiente" });
    expect(transporte).not.toHaveBeenCalled();
  });

  it("encolarNovedad con el id de una novedad de otro usuario falla sin pisarla", async () => {
    const { a, b } = await armarDos();
    const id = "44444444-4444-4444-8444-444444444444";
    const datos = {
      id,
      objetivoId: "obj",
      tipoId: "t",
      texto: "x",
      posicion: null,
      empresaId: "e",
    };
    await a.encolarNovedad(datos, []);
    await expect(
      b.encolarNovedad({ ...datos, texto: "y" }, []),
    ).rejects.toThrow(/otro usuario/i);
    await a.cargar();
    expect(a.estado().items[0]).toMatchObject({
      payload: { texto: "x" },
    });
  });

  it("no envia si la sesion del navegador ya no es la del dueno", async () => {
    const nombre = `cc-${++contador}`;
    const almacen = await abrirAlmacen({ nombre, usuarioId: "user-a" });
    abiertos.push(almacen);
    const transporte = vi.fn<Transporte>(async () => OK);
    let vigente = false;
    const cola = crearColaCliente({
      almacen,
      transporte,
      candado: crearCandadoMemoria(),
      entorno: entornoFalso(true).entorno,
      sesionVigente: () => vigente,
    });
    await cola.encolarEscaneo(esc);
    await cola.sincronizar();
    expect(transporte).not.toHaveBeenCalled();
    expect(cola.estado().items).toHaveLength(1);
    vigente = true;
    await cola.sincronizar();
    expect(transporte).toHaveBeenCalledTimes(1);
  });
});
