import { describe, expect, it } from "vitest";

import {
  describirFrecuencia,
  etiquetaEstado,
  moverElemento,
  validarPlan,
} from "./plan";

const base = {
  nombre: "Ronda nocturna",
  frecuencia: "cada_n_horas",
  cada_n_horas: "2",
  hora_inicio: "08:00",
  hora_fin: "",
  horarios: "",
  ventana_min: "30",
  tolerancia_min: "5",
};

describe("validarPlan - cada N horas", () => {
  it("acepta un plan valido y deja nulos los campos de horarios fijos", () => {
    expect(validarPlan(base)).toEqual({
      ok: true,
      valor: {
        nombre: "Ronda nocturna",
        orden_obligatorio: false,
        frecuencia: "cada_n_horas",
        cada_n_horas: 2,
        hora_inicio: "08:00",
        hora_fin: null,
        horarios: null,
        ventana_min: 30,
        tolerancia_min: 5,
      },
    });
  });

  it("interpreta el checkbox de orden obligatorio y la ventana activa", () => {
    const r = validarPlan({
      ...base,
      orden_obligatorio: "on",
      hora_fin: "20:00",
    });
    expect(r).toMatchObject({
      ok: true,
      valor: { orden_obligatorio: true, hora_fin: "20:00" },
    });
  });

  it.each([
    ["nombre", { nombre: "  " }],
    ["cada_n_horas", { cada_n_horas: "0" }],
    ["cada_n_horas", { cada_n_horas: "25" }],
    ["cada_n_horas", { cada_n_horas: "1.5" }],
    ["cada_n_horas", { cada_n_horas: "" }],
    ["hora_inicio", { hora_inicio: "" }],
    ["hora_inicio", { hora_inicio: "25:00" }],
    ["hora_fin", { hora_fin: "08:00" }],
    ["hora_fin", { hora_fin: "nunca" }],
    ["ventana_min", { ventana_min: "0" }],
    ["ventana_min", { ventana_min: "" }],
    ["tolerancia_min", { tolerancia_min: "-1" }],
    ["tolerancia_min", { tolerancia_min: "x" }],
  ])("rechaza %s invalido", (campo, cambio) => {
    const r = validarPlan({ ...base, ...cambio });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[campo]).toBeTruthy();
  });

  it("la tolerancia vacia vale 0", () => {
    expect(validarPlan({ ...base, tolerancia_min: "" })).toMatchObject({
      ok: true,
      valor: { tolerancia_min: 0 },
    });
  });
});

describe("validarPlan - horarios fijos", () => {
  const fijos = {
    ...base,
    frecuencia: "horarios_fijos",
    horarios: "22:00, 02:00",
  };

  it("parsea y ordena los horarios, descarta repetidos y anula cada N horas", () => {
    const r = validarPlan({ ...fijos, horarios: "22:00 02:00\n22:00,06:30" });
    expect(r).toEqual({
      ok: true,
      valor: expect.objectContaining({
        frecuencia: "horarios_fijos",
        horarios: ["02:00", "06:30", "22:00"],
        cada_n_horas: null,
        hora_inicio: null,
        hora_fin: null,
      }),
    });
  });

  it.each(["", "   ", "25:00", "22:00, tarde", "7:5"])(
    "rechaza horarios invalidos: %j",
    (horarios) => {
      const r = validarPlan({ ...fijos, horarios });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errores.horarios).toBeTruthy();
    },
  );

  it("rechaza una frecuencia desconocida", () => {
    const r = validarPlan({ ...base, frecuencia: "a_veces" });
    expect(r.ok).toBe(false);
  });
});

describe("describirFrecuencia", () => {
  it("cada N horas sin ventana activa", () => {
    expect(
      describirFrecuencia({
        frecuencia: "cada_n_horas",
        cada_n_horas: 2,
        hora_inicio: "08:00:00",
        hora_fin: null,
        horarios: null,
      }),
    ).toBe("Cada 2 h desde las 08:00");
  });

  it("cada 1 hora y con ventana activa", () => {
    expect(
      describirFrecuencia({
        frecuencia: "cada_n_horas",
        cada_n_horas: 1,
        hora_inicio: "08:00:00",
        hora_fin: "20:00:00",
        horarios: null,
      }),
    ).toBe("Cada 1 h, de 08:00 a 20:00");
  });

  it("horarios fijos", () => {
    expect(
      describirFrecuencia({
        frecuencia: "horarios_fijos",
        cada_n_horas: null,
        hora_inicio: null,
        hora_fin: null,
        horarios: ["22:00:00", "02:00:00"],
      }),
    ).toBe("A las 02:00 y 22:00");
  });
});

describe("moverElemento", () => {
  it("sube y baja un elemento sin mutar la lista original", () => {
    const original = ["a", "b", "c"];
    expect(moverElemento(original, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moverElemento(original, 1, 1)).toEqual(["a", "c", "b"]);
    expect(original).toEqual(["a", "b", "c"]);
  });

  it("no hace nada en los extremos o con indices invalidos", () => {
    expect(moverElemento(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moverElemento(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(moverElemento(["a", "b"], 5, -1)).toEqual(["a", "b"]);
    expect(moverElemento(["a", "b"], 5, -4)).toEqual(["a", "b"]); // origen fuera, destino dentro
    expect(moverElemento(["a", "b"], -1, 1)).toEqual(["a", "b"]);
  });
});

describe("etiquetaEstado", () => {
  it.each([
    ["pendiente", "Pendiente", "info"],
    ["en_curso", "En curso", "info"],
    ["completa", "Completa", "ok"],
    ["incompleta", "Incompleta", "alerta"],
    ["vencida", "Vencida", "peligro"],
  ] as const)("%s", (estado, texto, tono) => {
    expect(etiquetaEstado(estado)).toEqual({ texto, tono });
  });
});
