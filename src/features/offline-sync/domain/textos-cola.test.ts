import { describe, expect, it } from "vitest";

import {
  etiquetaItem,
  resumenTexto,
  textoErrorCola,
  type ItemCola,
} from "./textos-cola";

const base = {
  id: "i",
  dispositivoEn: "2026-01-10T12:00:00.000Z",
  creadoSeq: 1,
  estado: "pendiente" as const,
  intentos: 0,
  proximoIntento: null,
  errorMotivo: null,
};

describe("etiquetaItem", () => {
  it("describe cada tipo de operacion en lenguaje del guardia", () => {
    const fich = {
      ...base,
      tipo: "fichaje",
      payload: {
        objetivoId: "o",
        tipo: "egreso",
        lat: 0,
        lng: 0,
        precisionM: 1,
      },
    } as ItemCola;
    expect(etiquetaItem(fich)).toBe("Fichaje de egreso");
    expect(
      etiquetaItem({
        ...fich,
        payload: { ...fich.payload, tipo: "ingreso" },
      } as ItemCola),
    ).toBe("Fichaje de ingreso");
    const esc = {
      ...base,
      tipo: "escaneo",
      payload: {
        qrToken: "t",
        rondaEjecucionId: null,
        lat: 0,
        lng: 0,
        precisionM: 1,
      },
    } as ItemCola;
    expect(etiquetaItem(esc)).toBe("Escaneo de punto");
    expect(etiquetaItem(esc, "Porton")).toBe("Escaneo de Porton");
    expect(etiquetaItem({ ...base, tipo: "novedad" } as ItemCola)).toBe(
      "Novedad",
    );
    expect(etiquetaItem({ ...base, tipo: "adjunto" } as ItemCola)).toBe(
      "Foto de novedad",
    );
  });
});

describe("textoErrorCola", () => {
  it("traduce motivos conocidos", () => {
    expect(textoErrorCola("turno_ya_abierto")).toMatch(/turno abierto/i);
    expect(textoErrorCola("sin_turno_abierto")).toMatch(/turno/i);
    expect(textoErrorCola("foto_perdida")).toMatch(/foto/i);
    expect(textoErrorCola("novedad_rechazada")).toMatch(/novedad/i);
  });
  it("un motivo desconocido o nulo da un texto generico", () => {
    expect(textoErrorCola("???")).toMatch(/rechaz/i);
    expect(textoErrorCola(null)).toMatch(/rechaz/i);
  });
});

describe("resumenTexto", () => {
  const r = (pendientes: number, errores: number) => ({
    pendientes,
    errores,
    total: pendientes + errores,
    proximoIntento: null,
  });
  it("offline sin pendientes explica que se guarda en el dispositivo", () => {
    expect(
      resumenTexto({ online: false, sincronizando: false, resumen: r(0, 0) }),
    ).toMatch(/sin conexi/i);
  });
  it("offline con pendientes los cuenta", () => {
    expect(
      resumenTexto({ online: false, sincronizando: false, resumen: r(3, 0) }),
    ).toMatch(/3 pendientes/);
    expect(
      resumenTexto({ online: false, sincronizando: false, resumen: r(1, 0) }),
    ).toMatch(/1 pendiente\b/);
  });
  it("sincronizando", () => {
    expect(
      resumenTexto({ online: true, sincronizando: true, resumen: r(2, 0) }),
    ).toMatch(/sincronizando/i);
  });
  it("online con pendientes y errores", () => {
    expect(
      resumenTexto({ online: true, sincronizando: false, resumen: r(2, 1) }),
    ).toMatch(/2 pendientes.*1 con error/);
    expect(
      resumenTexto({ online: true, sincronizando: false, resumen: r(0, 2) }),
    ).toMatch(/2 con error/);
  });
});
