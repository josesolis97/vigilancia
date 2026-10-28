import { describe, expect, it, vi } from "vitest";

import {
  crearUbicacionConGate,
  SinTurnoError,
  type Posicion,
  type UbicacionPort,
} from "./ubicacion-port";

const POS: Posicion = { lat: -34.6, lng: -58.4, precisionM: 12 };

function puertoMock() {
  const posicionPuntual = vi.fn<UbicacionPort["posicionPuntual"]>(
    async () => POS,
  );
  return { posicionPuntual } satisfies UbicacionPort;
}

describe("crearUbicacionConGate (R3.5, Ley 25.326)", () => {
  it("sin turno abierto no se pide ubicacion fuera del fichaje", async () => {
    const puerto = puertoMock();
    const u = crearUbicacionConGate(puerto, () => false);
    await expect(u.enTurno()).rejects.toBeInstanceOf(SinTurnoError);
    expect(puerto.posicionPuntual).not.toHaveBeenCalled();
  });

  it("con turno abierto permite la lectura puntual", async () => {
    const puerto = puertoMock();
    const u = crearUbicacionConGate(puerto, () => true);
    await expect(u.enTurno()).resolves.toEqual(POS);
    expect(puerto.posicionPuntual).toHaveBeenCalledTimes(1);
  });

  it("el fichaje (ingreso/egreso) lee puntualmente aun sin turno", async () => {
    const puerto = puertoMock();
    const u = crearUbicacionConGate(puerto, () => false);
    await expect(u.paraFichaje()).resolves.toEqual(POS);
    expect(puerto.posicionPuntual).toHaveBeenCalledTimes(1);
  });

  it("tras el egreso local el puerto se bloquea de nuevo", async () => {
    const puerto = puertoMock();
    let enTurno = true;
    const u = crearUbicacionConGate(puerto, () => enTurno);
    await u.enTurno();
    enTurno = false;
    await expect(u.enTurno()).rejects.toBeInstanceOf(SinTurnoError);
    expect(puerto.posicionPuntual).toHaveBeenCalledTimes(1);
  });
});
