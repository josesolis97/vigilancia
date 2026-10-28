import { describe, expect, it, vi } from "vitest";

import {
  SinTurnoError,
  type UbicacionPort,
} from "@/features/fichaje/application/ubicacion-port";

import type { ItemCola } from "../domain/cola";
import { crearGateOffline, turnoAbiertoLocal } from "./gate-offline";

const BASE = { objetivoId: "obj", desde: "2026-01-10T08:00:00.000Z" };

function fichaje(
  tipo: "ingreso" | "egreso",
  seq: number,
  estado: ItemCola["estado"] = "pendiente",
): ItemCola {
  return {
    id: `f-${seq}`,
    duenoId: "user-1",
    tipo: "fichaje",
    dispositivoEn: "2026-01-10T12:00:00.000Z",
    creadoSeq: seq,
    estado,
    intentos: 0,
    proximoIntento: null,
    errorMotivo: null,
    payload: { objetivoId: "obj", tipo, lat: 0, lng: 0, precisionM: 5 },
  };
}

function puertoFalso() {
  const posicionPuntual = vi.fn(async () => ({
    lat: 1,
    lng: 2,
    precisionM: 5,
  }));
  return {
    puerto: { posicionPuntual } satisfies UbicacionPort,
    posicionPuntual,
  };
}

describe("gate de GPS con la cola offline (R3.5)", () => {
  it("con turno abierto y sin fichajes en cola se puede leer la posicion", async () => {
    const { puerto, posicionPuntual } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({ base: BASE, items: [] }));
    await expect(gate.enTurno()).resolves.toMatchObject({ lat: 1 });
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
  });

  it("un egreso encolado bloquea la captura posterior aunque el servidor siga viendo el turno abierto", async () => {
    const { puerto, posicionPuntual } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({
      base: BASE,
      items: [fichaje("egreso", 1)],
    }));
    await expect(gate.enTurno()).rejects.toBeInstanceOf(SinTurnoError);
    expect(posicionPuntual).not.toHaveBeenCalled();
  });

  it("el gate lee la cola en cada llamada: el egreso encolado DESPUES tambien bloquea", async () => {
    const { puerto, posicionPuntual } = puertoFalso();
    let items: ItemCola[] = [];
    const gate = crearGateOffline(puerto, () => ({ base: BASE, items }));
    await gate.enTurno();
    items = [fichaje("egreso", 1)];
    await expect(gate.enTurno()).rejects.toBeInstanceOf(SinTurnoError);
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
  });

  it("un ingreso encolado sin turno conocido habilita la captura (turno offline)", async () => {
    const { puerto } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({
      base: null,
      items: [fichaje("ingreso", 1)],
    }));
    await expect(gate.enTurno()).resolves.toBeDefined();
  });

  it("sin turno (ni conocido ni encolado) no se toca el GPS", async () => {
    const { puerto, posicionPuntual } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({ base: null, items: [] }));
    await expect(gate.enTurno()).rejects.toBeInstanceOf(SinTurnoError);
    expect(posicionPuntual).not.toHaveBeenCalled();
  });

  it("un egreso rechazado (error) ya no bloquea: el turno sigue abierto", async () => {
    const { puerto } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({
      base: BASE,
      items: [fichaje("egreso", 1, "error")],
    }));
    await expect(gate.enTurno()).resolves.toBeDefined();
  });

  it("la lectura puntual del fichaje sigue disponible tras un egreso (para volver a ingresar)", async () => {
    const { puerto, posicionPuntual } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({
      base: BASE,
      items: [fichaje("egreso", 1)],
    }));
    await expect(gate.paraFichaje()).resolves.toBeDefined();
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
  });

  it("nunca existe una API de seguimiento continuo en el puerto", () => {
    const { puerto } = puertoFalso();
    const gate = crearGateOffline(puerto, () => ({ base: BASE, items: [] }));
    expect(Object.keys(gate).sort()).toEqual(["enTurno", "paraFichaje"]);
    expect(Object.keys(puerto)).toEqual(["posicionPuntual"]);
  });
});

describe("turnoAbiertoLocal", () => {
  it("combina el turno conocido con la cola", () => {
    expect(turnoAbiertoLocal(BASE, [])).toBe(true);
    expect(turnoAbiertoLocal(BASE, [fichaje("egreso", 1)])).toBe(false);
    expect(turnoAbiertoLocal(null, [fichaje("ingreso", 1)])).toBe(true);
    expect(turnoAbiertoLocal(null, [])).toBe(false);
  });
});
