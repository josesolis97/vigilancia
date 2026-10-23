import { describe, expect, it, vi } from "vitest";

import type { ColaCliente, Desenlace } from "./cola-cliente";
import {
  crearEnviarEscaneo,
  crearEnviarFichaje,
  crearEnviarNovedad,
} from "./adaptadores";

function colaFalsa(desenlace: Desenlace, extra: Partial<ColaCliente> = {}) {
  const cola = {
    encolarFichaje: vi.fn(async (d) => ({ id: d.id ?? "f1" })),
    encolarEscaneo: vi.fn(async (d) => ({ id: d.id ?? "e1" })),
    encolarNovedad: vi.fn(async (d) => ({
      novedad: { id: d.id ?? "n1" },
      adjuntos: [],
    })),
    enviarYEsperar: vi.fn(async () => desenlace),
    estado: vi.fn(() => ({ items: [] })),
    ...extra,
  };
  return cola as unknown as ColaCliente & typeof cola;
}

const fichaje = {
  id: "f-1",
  objetivoId: "o1",
  tipo: "ingreso" as const,
  lat: 1,
  lng: 2,
  precisionM: 9,
  dispositivoEn: "2026-01-10T12:00:00.000Z",
};

describe("crearEnviarFichaje", () => {
  it("encola con el UUID y la hora del dispositivo del formulario", async () => {
    const cola = colaFalsa({ tipo: "confirmado", resultado: {} });
    await crearEnviarFichaje(cola)(fichaje);
    expect(cola.encolarFichaje).toHaveBeenCalledWith({
      id: "f-1",
      objetivoId: "o1",
      tipo: "ingreso",
      lat: 1,
      lng: 2,
      precisionM: 9,
      dispositivoEn: "2026-01-10T12:00:00.000Z",
    });
    expect(cola.enviarYEsperar).toHaveBeenCalledWith("f-1");
  });
  it("confirmado -> ok sin pendiente", async () => {
    const r = await crearEnviarFichaje(
      colaFalsa({ tipo: "confirmado", resultado: {} }),
    )(fichaje);
    expect(r).toEqual({ ok: true });
  });
  it("pendiente (offline) -> ok marcado como pendiente: el turno cambia localmente", async () => {
    const r = await crearEnviarFichaje(colaFalsa({ tipo: "pendiente" }))(
      fichaje,
    );
    expect(r).toEqual({ ok: true, pendiente: true });
  });
  it("rechazado -> motivo conocido", async () => {
    const r = await crearEnviarFichaje(
      colaFalsa({ tipo: "rechazado", motivo: "turno_ya_abierto" }),
    )(fichaje);
    expect(r).toEqual({ ok: false, motivo: "turno_ya_abierto" });
  });
  it("rechazado por permisos -> no_autorizado", async () => {
    const r = await crearEnviarFichaje(
      colaFalsa({ tipo: "rechazado", motivo: "no_autorizado" }),
    )(fichaje);
    expect(r).toEqual({ ok: false, motivo: "no_autorizado" });
  });
  it("rechazado con motivo desconocido -> error generico", async () => {
    const r = await crearEnviarFichaje(
      colaFalsa({ tipo: "rechazado", motivo: "algo_raro" }),
    )(fichaje);
    expect(r).toEqual({ ok: false, motivo: "error" });
  });
});

const escaneo = {
  id: "e-1",
  qrToken: "tok-1",
  rondaEjecucionId: "r1",
  lat: 1,
  lng: 2,
  precisionM: 9,
  dispositivoEn: "2026-01-10T12:00:00.000Z",
};
const PUNTOS = [
  {
    id: "p1",
    nombre: "Porton",
    qrToken: "tok-1",
    objetivoId: "o1",
    radioM: 30,
  },
];

describe("crearEnviarEscaneo", () => {
  it("encola con id, ronda y token", async () => {
    const cola = colaFalsa({ tipo: "pendiente" });
    await crearEnviarEscaneo(cola, PUNTOS)(escaneo);
    expect(cola.encolarEscaneo).toHaveBeenCalledWith(escaneo);
    expect(cola.enviarYEsperar).toHaveBeenCalledWith("e-1");
  });
  it("confirmado -> resultado del servidor con el nombre y radio del punto", async () => {
    const fila = {
      valido: true,
      motivos: [],
      distancia_m: 4,
      reloj_sospechoso: false,
      ronda_ejecucion_id: "r1",
      punto_control_id: "p1",
    };
    const r = await crearEnviarEscaneo(
      colaFalsa({ tipo: "confirmado", resultado: fila }),
      PUNTOS,
    )(escaneo);
    expect(r).toMatchObject({
      ok: true,
      valido: true,
      puntoControlId: "p1",
      puntoNombre: "Porton",
      radioM: 30,
      distanciaM: 4,
    });
  });
  it("pendiente -> encolado, con el punto si el token es conocido", async () => {
    const r = await crearEnviarEscaneo(
      colaFalsa({ tipo: "pendiente" }),
      PUNTOS,
    )(escaneo);
    expect(r).toEqual({
      ok: false,
      motivo: "encolado",
      puntoControlId: "p1",
      puntoNombre: "Porton",
    });
  });
  it("pendiente con token desconocido -> encolado sin punto", async () => {
    const r = await crearEnviarEscaneo(
      colaFalsa({ tipo: "pendiente" }),
      PUNTOS,
    )({ ...escaneo, qrToken: "otro" });
    expect(r).toEqual({
      ok: false,
      motivo: "encolado",
      puntoControlId: null,
      puntoNombre: null,
    });
  });
  it("rechazado -> motivos conocidos o error", async () => {
    const e = (motivo: string) =>
      crearEnviarEscaneo(
        colaFalsa({ tipo: "rechazado", motivo }),
        PUNTOS,
      )(escaneo);
    expect(await e("no_autorizado")).toEqual({
      ok: false,
      motivo: "no_autorizado",
    });
    expect(await e("ubicacion_requerida")).toEqual({
      ok: false,
      motivo: "ubicacion_requerida",
    });
    expect(await e("lo_que_sea")).toEqual({ ok: false, motivo: "error" });
  });
});

const novedad = {
  id: "n-1",
  objetivoId: "o1",
  tipoId: "t1",
  texto: "x",
  posicion: null,
  fotos: [new Blob(["a"]), new Blob(["b"])],
};

describe("crearEnviarNovedad", () => {
  it("encola la novedad con sus fotos y la empresa", async () => {
    const cola = colaFalsa({ tipo: "pendiente" });
    await crearEnviarNovedad(cola, "emp-1")(novedad);
    expect(cola.encolarNovedad).toHaveBeenCalledWith(
      {
        id: "n-1",
        objetivoId: "o1",
        tipoId: "t1",
        texto: "x",
        posicion: null,
        empresaId: "emp-1",
      },
      novedad.fotos,
    );
    expect(cola.enviarYEsperar).toHaveBeenCalledWith("n-1");
  });
  it("pendiente -> guardada en el dispositivo", async () => {
    const r = await crearEnviarNovedad(
      colaFalsa({ tipo: "pendiente" }),
      "emp-1",
    )(novedad);
    expect(r).toEqual({ ok: true, estado: "guardada", fotosPendientes: 2 });
  });
  it("confirmada sin fotos en cola -> registrada", async () => {
    const r = await crearEnviarNovedad(
      colaFalsa({ tipo: "confirmado", resultado: {} }),
      "emp-1",
    )({ ...novedad, fotos: [] });
    expect(r).toEqual({ ok: true, estado: "registrada", fotosPendientes: 0 });
  });
  it("confirmada con fotos que siguen en la cola las cuenta", async () => {
    const cola = colaFalsa(
      { tipo: "confirmado", resultado: {} },
      {
        estado: vi.fn(() => ({
          items: [
            { tipo: "adjunto", payload: { novedadId: "n-1" } },
            { tipo: "adjunto", payload: { novedadId: "otra" } },
            { tipo: "escaneo", payload: {} },
          ],
        })) as never,
      },
    );
    const r = await crearEnviarNovedad(cola, "emp-1")(novedad);
    expect(r).toEqual({ ok: true, estado: "registrada", fotosPendientes: 1 });
  });
  it("rechazada -> motivo de dominio", async () => {
    const r = await crearEnviarNovedad(
      colaFalsa({ tipo: "rechazado", motivo: "foto_requerida" }),
      "emp-1",
    )(novedad);
    expect(r).toEqual({ ok: false, motivo: "foto_requerida" });
  });
  it("rechazada con motivo desconocido -> error generico", async () => {
    const r = await crearEnviarNovedad(
      colaFalsa({ tipo: "rechazado", motivo: "zzz" }),
      "emp-1",
    )(novedad);
    expect(r).toEqual({ ok: false, motivo: "error" });
  });
});
