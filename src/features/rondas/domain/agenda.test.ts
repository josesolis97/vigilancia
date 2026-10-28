import { describe, expect, it } from "vitest";

import { generarAgenda, rangoDiaLocal, type PlanAgenda } from "./agenda";

const AR = "America/Argentina/Buenos_Aires";
// Dia local AR 2026-10-21: 00:00 AR = 03:00Z (AR no tiene DST, UTC-3).
const DIA_DESDE = new Date("2026-10-21T03:00:00Z");
const DIA_HASTA = new Date("2026-10-22T03:00:00Z");

const cada2h: PlanAgenda = {
  frecuencia: "cada_n_horas",
  cadaNHoras: 2,
  horaInicio: "08:00:00",
  horaFin: null,
  ventanaMin: 30,
  toleranciaMin: 5,
};

const fijos: PlanAgenda = {
  frecuencia: "horarios_fijos",
  horarios: ["22:00:00", "02:00:00"],
  ventanaMin: 20,
  toleranciaMin: 0,
};

const inicios = (r: { programadaInicio: string }[]) =>
  r.map((e) => e.programadaInicio);

describe("generarAgenda - cada N horas", () => {
  it("cada 2 h desde las 08:00 cubre las 24 h con una serie continua", () => {
    const r = generarAgenda(cada2h, DIA_DESDE, DIA_HASTA, AR);
    expect(r).toHaveLength(12);
    // 00,02,04,06 (serie del dia anterior) y 08..22 (serie del dia).
    expect(r[0].programadaInicio).toBe("2026-10-21T03:00:00.000Z");
    expect(r[4].programadaInicio).toBe("2026-10-21T11:00:00.000Z"); // 08:00 AR
    expect(r[11].programadaInicio).toBe("2026-10-22T01:00:00.000Z"); // 22:00 AR
  });

  it("respeta la hora de fin de la ventana activa diaria", () => {
    const plan: PlanAgenda = { ...cada2h, horaFin: "14:00:00" };
    const r = generarAgenda(plan, DIA_DESDE, DIA_HASTA, AR);
    expect(inicios(r)).toEqual([
      "2026-10-21T11:00:00.000Z",
      "2026-10-21T13:00:00.000Z",
      "2026-10-21T15:00:00.000Z",
      "2026-10-21T17:00:00.000Z",
    ]);
  });

  it("la ventana activa puede cruzar la medianoche", () => {
    const plan: PlanAgenda = {
      ...cada2h,
      horaInicio: "22:00",
      horaFin: "04:00",
    };
    const r = generarAgenda(plan, DIA_DESDE, DIA_HASTA, AR);
    // 00:00, 02:00, 04:00 de la serie del dia anterior + 22:00 de hoy.
    expect(inicios(r)).toEqual([
      "2026-10-21T03:00:00.000Z",
      "2026-10-21T05:00:00.000Z",
      "2026-10-21T07:00:00.000Z",
      "2026-10-22T01:00:00.000Z",
    ]);
  });

  it("calcula ventanaFin = inicio + ventana + tolerancia", () => {
    const [primera] = generarAgenda(cada2h, DIA_DESDE, DIA_HASTA, AR);
    expect(primera.ventanaFin).toBe("2026-10-21T03:35:00.000Z");
  });
});

describe("generarAgenda - horarios fijos", () => {
  it("22:00 y 02:00 generan exactamente 2 ejecuciones, ordenadas", () => {
    const r = generarAgenda(fijos, DIA_DESDE, DIA_HASTA, AR);
    expect(inicios(r)).toEqual([
      "2026-10-21T05:00:00.000Z", // 02:00 AR
      "2026-10-22T01:00:00.000Z", // 22:00 AR
    ]);
  });

  it("descarta horarios repetidos", () => {
    const plan: PlanAgenda = {
      ...fijos,
      horarios: ["02:00", "02:00:00", "22:00"],
    };
    expect(generarAgenda(plan, DIA_DESDE, DIA_HASTA, AR)).toHaveLength(2);
  });
});

describe("generarAgenda - idempotencia y rangos", () => {
  it("regenerar el mismo rango da exactamente lo mismo", () => {
    const a = generarAgenda(cada2h, DIA_DESDE, DIA_HASTA, AR);
    const b = generarAgenda(cada2h, DIA_DESDE, DIA_HASTA, AR);
    expect(b).toEqual(a);
  });

  it("rangos contiguos no duplican ni pierden ejecuciones", () => {
    const medio = new Date("2026-10-21T12:00:00Z");
    const completo = generarAgenda(cada2h, DIA_DESDE, DIA_HASTA, AR);
    const partes = [
      ...generarAgenda(cada2h, DIA_DESDE, medio, AR),
      ...generarAgenda(cada2h, medio, DIA_HASTA, AR),
    ];
    expect(partes).toEqual(completo);
  });

  it("incluye el limite inferior y excluye el superior", () => {
    const exacto = new Date("2026-10-21T11:00:00Z"); // 08:00 AR
    const r = generarAgenda(
      cada2h,
      exacto,
      new Date("2026-10-21T13:00:00Z"),
      AR,
    );
    expect(inicios(r)).toEqual(["2026-10-21T11:00:00.000Z"]);
  });

  it("rango vacio o invertido no genera nada", () => {
    expect(generarAgenda(cada2h, DIA_HASTA, DIA_DESDE, AR)).toEqual([]);
    expect(generarAgenda(cada2h, DIA_DESDE, DIA_DESDE, AR)).toEqual([]);
  });
});

describe("generarAgenda - zona horaria", () => {
  it("usa el desfasaje vigente de la zona en cada fecha (DST)", () => {
    const plan: PlanAgenda = { ...fijos, horarios: ["12:00"] };
    const invierno = generarAgenda(
      plan,
      new Date("2026-03-28T00:00:00Z"),
      new Date("2026-03-29T00:00:00Z"),
      "Europe/Madrid",
    );
    const verano = generarAgenda(
      plan,
      new Date("2026-03-29T00:00:00Z"),
      new Date("2026-03-30T00:00:00Z"),
      "Europe/Madrid",
    );
    expect(inicios(invierno)).toEqual(["2026-03-28T11:00:00.000Z"]); // UTC+1
    expect(inicios(verano)).toEqual(["2026-03-29T10:00:00.000Z"]); // UTC+2
  });

  it("resuelve la hora de pared justo despues del cambio de DST", () => {
    const plan: PlanAgenda = { ...fijos, horarios: ["03:30"] };
    const r = generarAgenda(
      plan,
      new Date("2026-03-08T00:00:00Z"),
      new Date("2026-03-09T00:00:00Z"),
      "America/New_York",
    );
    expect(inicios(r)).toEqual(["2026-03-08T07:30:00.000Z"]); // EDT, UTC-4
  });

  it("23:30 AR cae en el dia local correcto (02:30Z del dia siguiente)", () => {
    const plan: PlanAgenda = { ...fijos, horarios: ["23:30"] };
    const r = generarAgenda(plan, DIA_DESDE, DIA_HASTA, AR);
    expect(inicios(r)).toEqual(["2026-10-22T02:30:00.000Z"]);
  });
});

describe("rangoDiaLocal", () => {
  it("devuelve el dia calendario local (23:30 AR sigue siendo el mismo dia)", () => {
    const r = rangoDiaLocal(new Date("2026-10-22T02:30:00Z"), AR); // 23:30 del 21/10 AR
    expect(r.desde.toISOString()).toBe("2026-10-21T03:00:00.000Z");
    expect(r.hasta.toISOString()).toBe("2026-10-22T03:00:00.000Z");
  });

  it("respeta un dia de 23 h por DST", () => {
    const r = rangoDiaLocal(new Date("2026-03-29T12:00:00Z"), "Europe/Madrid");
    expect(r.desde.toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(r.hasta.toISOString()).toBe("2026-03-29T22:00:00.000Z");
  });
});
