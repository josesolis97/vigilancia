// @vitest-environment node
import "fake-indexeddb/auto";

import { afterEach, describe, expect, it } from "vitest";

import { abrirAlmacen, type Almacen } from "../infrastructure/almacen-idb";
import {
  buscarPuntoPorToken,
  guardarInicio,
  guardarSesion,
  leerInicio,
  leerSesion,
  rondaDeCache,
  type InicioOffline,
} from "./cache-offline";

let n = 0;
const abiertos: Almacen[] = [];
async function almacen() {
  const a = await abrirAlmacen({ nombre: `cache-${++n}`, usuarioId: "u1" });
  abiertos.push(a);
  return a;
}
afterEach(() => abiertos.splice(0).forEach((a) => a.cerrar()));

const ronda = (id: string) => ({
  id,
  programadaInicio: "2026-01-10T11:00:00.000Z",
  ventanaFin: "2026-01-10T11:15:00.000Z",
  estado: "pendiente" as const,
  sincronizadaTarde: false,
  planNombre: "Plan",
  ordenObligatorio: false,
  puntos: [{ id: "p1", nombre: "Porton", orden: 1, escaneado: false }],
});

const INICIO: InicioOffline = {
  generadoEn: "2026-01-10T10:00:00.000Z",
  objetivos: [{ id: "o1", nombre: "Planta" }],
  turno: { objetivoId: "o1", desde: "2026-01-10T08:00:00.000Z" },
  precisionMaxM: 50,
  rondasPorObjetivo: {
    o1: {
      objetivoNombre: "Planta",
      tz: "America/Argentina/Buenos_Aires",
      rondas: [ronda("r1"), ronda("r2")],
    },
  },
  tiposNovedad: [
    {
      id: "t1",
      nombre: "Sin novedad",
      gravedad: "info",
      requiere_foto: false,
      activo: true,
    },
  ],
  puntos: [
    {
      id: "p1",
      nombre: "Porton",
      qrToken: "tok-1",
      objetivoId: "o1",
      radioM: 30,
    },
  ],
};

describe("cache offline del guardia", () => {
  it("guarda y lee el inicio (objetivos, turno, rondas, tipos, puntos)", async () => {
    const a = await almacen();
    await guardarInicio(a, INICIO);
    const leido = await leerInicio(a);
    expect(leido?.datos).toEqual(INICIO);
    expect(typeof leido?.guardadoEn).toBe("number");
  });

  it("sin datos guardados devuelve undefined (primer uso sin conexion)", async () => {
    const a = await almacen();
    expect(await leerInicio(a)).toBeUndefined();
    expect(await leerSesion(a)).toBeUndefined();
  });

  it("guardar de nuevo reemplaza el inicio anterior", async () => {
    const a = await almacen();
    await guardarInicio(a, INICIO);
    await guardarInicio(a, { ...INICIO, turno: null });
    expect((await leerInicio(a))?.datos.turno).toBeNull();
  });

  it("guarda y lee la sesion del chrome (nombre, empresa, logo)", async () => {
    const a = await almacen();
    const sesion = {
      nombre: "Ana",
      empresaNombre: "Acme",
      empresaId: "e1",
      userId: "u1",
      logoUrl: null,
    };
    await guardarSesion(a, sesion);
    expect((await leerSesion(a))?.datos).toEqual(sesion);
  });
});

describe("rondaDeCache", () => {
  it("encuentra una ronda por id en cualquier objetivo", () => {
    expect(rondaDeCache(INICIO, "r2")?.ronda.id).toBe("r2");
    expect(rondaDeCache(INICIO, "r2")?.tz).toBe(
      "America/Argentina/Buenos_Aires",
    );
    expect(rondaDeCache(INICIO, "nada")).toBeUndefined();
  });
});

describe("buscarPuntoPorToken", () => {
  it("resuelve el punto del token (para dar feedback offline)", () => {
    expect(buscarPuntoPorToken(INICIO.puntos, "tok-1")).toMatchObject({
      id: "p1",
      nombre: "Porton",
      radioM: 30,
    });
  });
  it("un token desconocido devuelve undefined", () => {
    expect(buscarPuntoPorToken(INICIO.puntos, "otro")).toBeUndefined();
    expect(buscarPuntoPorToken([], "tok-1")).toBeUndefined();
  });
});
