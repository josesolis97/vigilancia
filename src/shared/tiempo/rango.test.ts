import { describe, expect, it } from "vitest";

import {
  diaLocal,
  limitesUtc,
  MAX_DIAS_RANGO,
  sumarDias,
  validarRango,
  fechaHoraLocal,
  instanteDeLocal,
} from "./rango";

describe("validarRango (R8.3)", () => {
  it("acepta un solo dia (desde = hasta, ambos inclusive)", () => {
    expect(validarRango("2026-10-23", "2026-10-23")).toEqual({
      ok: true,
      dias: 1,
    });
  });

  it("acepta un rango normal y cuenta los dias inclusive", () => {
    expect(validarRango("2026-10-01", "2026-10-07")).toEqual({
      ok: true,
      dias: 7,
    });
  });

  it("acepta exactamente 31 dias (el maximo)", () => {
    expect(MAX_DIAS_RANGO).toBe(31);
    expect(validarRango("2026-10-01", "2026-10-31")).toEqual({
      ok: true,
      dias: 31,
    });
  });

  it("rechaza 32 dias con el mensaje del maximo", () => {
    const r = validarRango("2026-10-01", "2026-11-01");
    expect(r).toMatchObject({ ok: false, error: "rango_excede_maximo" });
    if (!r.ok) expect(r.mensaje).toContain("31");
  });

  it("rechaza un rango de 60 dias", () => {
    expect(validarRango("2026-09-01", "2026-10-30")).toMatchObject({
      ok: false,
      error: "rango_excede_maximo",
    });
  });

  it("rechaza hasta anterior a desde", () => {
    expect(validarRango("2026-10-23", "2026-10-22")).toMatchObject({
      ok: false,
      error: "desde_posterior_a_hasta",
    });
  });

  it("cuenta bien los dias a traves de un cambio de anio", () => {
    expect(validarRango("2026-12-25", "2027-01-05")).toEqual({
      ok: true,
      dias: 12,
    });
  });

  it("respeta un maximo distinto", () => {
    expect(validarRango("2026-10-01", "2026-10-04", 3)).toMatchObject({
      ok: false,
      error: "rango_excede_maximo",
    });
    expect(validarRango("2026-10-01", "2026-10-03", 3)).toMatchObject({
      ok: true,
    });
  });

  it.each([
    ["", "2026-10-01"],
    ["2026-10-01", ""],
    ["01/10/2026", "2026-10-02"],
    ["2026-10-1", "2026-10-02"],
    ["2026-10-01T00:00:00Z", "2026-10-02"],
  ])("rechaza el formato invalido %j / %j", (desde, hasta) => {
    expect(validarRango(desde, hasta)).toMatchObject({
      ok: false,
      error: "formato_invalido",
    });
  });

  it.each([
    ["2026-02-30", "2026-03-01"],
    ["2026-13-01", "2026-13-02"],
    ["2026-00-10", "2026-01-10"],
    ["2026-10-32", "2026-11-01"],
  ])("rechaza la fecha inexistente %j / %j", (desde, hasta) => {
    expect(validarRango(desde, hasta)).toMatchObject({
      ok: false,
      error: "fecha_invalida",
    });
  });

  it("acepta el 29 de febrero solo en anio bisiesto", () => {
    expect(validarRango("2028-02-29", "2028-02-29")).toMatchObject({
      ok: true,
    });
    expect(validarRango("2026-02-29", "2026-02-29")).toMatchObject({
      ok: false,
      error: "fecha_invalida",
    });
  });
});

describe("sumarDias", () => {
  it("rechaza una fecha invalida en vez de inventar otra", () => {
    expect(() => sumarDias("garbage", 1)).toThrow();
    expect(() => sumarDias("2026-02-30", 1)).toThrow();
  });

  it("suma y resta dias de calendario", () => {
    expect(sumarDias("2026-10-23", 1)).toBe("2026-10-24");
    expect(sumarDias("2026-10-31", 1)).toBe("2026-11-01");
    expect(sumarDias("2026-10-01", -1)).toBe("2026-09-30");
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2026-10-23", 0)).toBe("2026-10-23");
  });
});

describe("diaLocal: dia calendario en la zona de la empresa (R8.1)", () => {
  it("23:30 AR (02:30 UTC del dia siguiente) cae en el dia local, no en el UTC", () => {
    expect(diaLocal("2026-10-24T02:30:00Z")).toBe("2026-10-23");
  });

  it("00:30 AR (03:30 UTC) ya es el dia siguiente", () => {
    expect(diaLocal("2026-10-24T03:30:00Z")).toBe("2026-10-24");
  });

  it("el limite exacto 03:00 UTC es la medianoche local", () => {
    expect(diaLocal("2026-10-24T03:00:00Z")).toBe("2026-10-24");
    expect(diaLocal("2026-10-24T02:59:59Z")).toBe("2026-10-23");
  });

  it("completa con cero el mes y el dia de un digito", () => {
    expect(diaLocal("2026-09-05T12:00:00Z")).toBe("2026-09-05");
  });

  it("usa la zona indicada", () => {
    expect(diaLocal("2026-10-24T02:30:00Z", "UTC")).toBe("2026-10-24");
  });
});

describe("limitesUtc: rango local -> intervalo UTC semiabierto", () => {
  it("un dia AR = [03:00Z del dia, 03:00Z del siguiente)", () => {
    expect(limitesUtc("2026-10-23", "2026-10-23")).toEqual({
      inicio: "2026-10-23T03:00:00.000Z",
      fin: "2026-10-24T03:00:00.000Z",
    });
  });

  it("incluye los eventos de 23:30 AR del ultimo dia del rango", () => {
    const { inicio, fin } = limitesUtc("2026-10-20", "2026-10-23");
    const evento = "2026-10-24T02:30:00.000Z"; // 23:30 AR del 23
    expect(evento >= inicio && evento < fin).toBe(true);
  });

  it("excluye 00:00 AR del dia siguiente al rango", () => {
    const { fin } = limitesUtc("2026-10-20", "2026-10-23");
    expect("2026-10-24T03:00:00.000Z" < fin).toBe(false);
  });

  it("excluye 23:59 AR de la vispera", () => {
    const { inicio } = limitesUtc("2026-10-20", "2026-10-23");
    expect("2026-10-20T02:59:59.000Z" >= inicio).toBe(false);
    expect("2026-10-20T03:00:00.000Z" >= inicio).toBe(true);
  });

  it("un rango de varios dias abarca todos", () => {
    expect(limitesUtc("2026-10-01", "2026-10-31")).toEqual({
      inicio: "2026-10-01T03:00:00.000Z",
      fin: "2026-11-01T03:00:00.000Z",
    });
  });

  it("funciona con una zona con horario de verano (Nueva York)", () => {
    // 2026-03-08 es el cambio a horario de verano: ese dia dura 23 horas.
    expect(limitesUtc("2026-03-08", "2026-03-08", "America/New_York")).toEqual({
      inicio: "2026-03-08T05:00:00.000Z",
      fin: "2026-03-09T04:00:00.000Z",
    });
  });

  it("una transicion de horario cerca de la medianoche (Sydney) no corre el limite", () => {
    // 2026-10-04 02:00 AEST pasa a 03:00 AEDT: la medianoche del 4 aun es +10, la del 5 ya es +11.
    expect(limitesUtc("2026-10-04", "2026-10-04", "Australia/Sydney")).toEqual({
      inicio: "2026-10-03T14:00:00.000Z",
      fin: "2026-10-04T13:00:00.000Z",
    });
  });

  it("una zona con desfasaje de media hora (Kolkata, +05:30)", () => {
    expect(limitesUtc("2026-10-23", "2026-10-23", "Asia/Kolkata")).toEqual({
      inicio: "2026-10-22T18:30:00.000Z",
      fin: "2026-10-23T18:30:00.000Z",
    });
  });

  it("rechaza fechas invalidas", () => {
    expect(() => limitesUtc("2026-02-30", "2026-03-01")).toThrow();
  });

  it("con zona UTC los limites son medianoche UTC", () => {
    expect(limitesUtc("2026-10-23", "2026-10-24", "UTC")).toEqual({
      inicio: "2026-10-23T00:00:00.000Z",
      fin: "2026-10-25T00:00:00.000Z",
    });
  });
});

describe("instanteDeLocal (fecha y hora locales de la empresa -> instante UTC)", () => {
  it("AR (UTC-3): 14:30 local son las 17:30 UTC", () => {
    expect(instanteDeLocal("2026-10-23", "14:30")).toBe(
      "2026-10-23T17:30:00.000Z",
    );
  });

  it("23:30 AR cae en el dia siguiente en UTC", () => {
    expect(instanteDeLocal("2026-10-23", "23:30")).toBe(
      "2026-10-24T02:30:00.000Z",
    );
  });

  it("00:00 local es la medianoche local", () => {
    expect(instanteDeLocal("2026-10-23", "00:00")).toBe(
      "2026-10-23T03:00:00.000Z",
    );
  });

  it("zona con desfasaje de media hora (Kolkata)", () => {
    expect(instanteDeLocal("2026-10-23", "08:15", "Asia/Kolkata")).toBe(
      "2026-10-23T02:45:00.000Z",
    );
  });

  it("Sydney antes y despues del cambio de horario (2026-10-04)", () => {
    expect(instanteDeLocal("2026-10-04", "01:30", "Australia/Sydney")).toBe(
      "2026-10-03T15:30:00.000Z",
    );
    expect(instanteDeLocal("2026-10-04", "12:00", "Australia/Sydney")).toBe(
      "2026-10-04T01:00:00.000Z",
    );
  });

  it("Nueva York en horario de verano", () => {
    expect(instanteDeLocal("2026-07-01", "09:00", "America/New_York")).toBe(
      "2026-07-01T13:00:00.000Z",
    );
  });

  it.each([
    ["2026-02-30", "10:00"],
    ["2026-13-01", "10:00"],
    ["26-10-23", "10:00"],
    ["2026-10-23", "24:00"],
    ["2026-10-23", "10:60"],
    ["2026-10-23", "7:05"],
    ["2026-10-23", ""],
    ["", "10:00"],
  ])("rechaza %s %s", (fecha, hora) => {
    expect(instanteDeLocal(fecha, hora)).toBeNull();
  });
});

describe("fechaHoraLocal (instante UTC -> fecha y hora locales)", () => {
  it("AR: 17:30 UTC son las 14:30 del mismo dia", () => {
    expect(fechaHoraLocal("2026-10-23T17:30:00.000Z")).toEqual({
      fecha: "2026-10-23",
      hora: "14:30",
    });
  });

  it("02:30 UTC del 24 son las 23:30 del 23 en AR", () => {
    expect(fechaHoraLocal("2026-10-24T02:30:00.000Z")).toEqual({
      fecha: "2026-10-23",
      hora: "23:30",
    });
  });

  it("medianoche local se muestra como 00:00 (no 24:00)", () => {
    expect(fechaHoraLocal("2026-10-23T03:00:00.000Z")).toEqual({
      fecha: "2026-10-23",
      hora: "00:00",
    });
  });

  it("es la inversa de instanteDeLocal", () => {
    for (const tz of [
      "America/Argentina/Buenos_Aires",
      "Asia/Kolkata",
      "Australia/Sydney",
    ]) {
      const iso = instanteDeLocal("2026-10-05", "22:45", tz)!;
      expect(fechaHoraLocal(iso, tz)).toEqual({
        fecha: "2026-10-05",
        hora: "22:45",
      });
    }
  });
});
