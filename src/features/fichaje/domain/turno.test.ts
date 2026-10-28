import { describe, expect, it } from "vitest";

import { turnoAbierto, validarFichaje, type Fichaje } from "./turno";

const f = (
  id: string,
  tipo: Fichaje["tipo"],
  ts: string,
  extra: Partial<Fichaje> = {},
): Fichaje => ({
  id,
  tipo,
  objetivoId: "obj-1",
  servidorEn: ts,
  ...extra,
});

describe("turnoAbierto (R3.2)", () => {
  it("sin fichajes no hay turno", () => {
    expect(turnoAbierto([])).toBeNull();
  });

  it("ingreso sin egreso abre turno", () => {
    const t = turnoAbierto([f("a", "ingreso", "2026-01-01T08:00:00Z")]);
    expect(t).toMatchObject({ objetivoId: "obj-1", ingresoId: "a" });
  });

  it("ingreso seguido de egreso cierra el turno", () => {
    expect(
      turnoAbierto([
        f("a", "ingreso", "2026-01-01T08:00:00Z"),
        f("b", "egreso", "2026-01-01T16:00:00Z"),
      ]),
    ).toBeNull();
  });

  it("ordena por servidorEn sin importar el orden del arreglo", () => {
    const t = turnoAbierto([
      f("c", "ingreso", "2026-01-02T08:00:00Z"),
      f("b", "egreso", "2026-01-01T16:00:00Z"),
      f("a", "ingreso", "2026-01-01T08:00:00Z"),
    ]);
    expect(t?.ingresoId).toBe("c");
  });

  it("una correccion de supervisor (egreso con corrige_a) cierra el turno (R3.6)", () => {
    const t = turnoAbierto([
      f("a", "ingreso", "2026-01-01T08:00:00Z"),
      f("c", "egreso", "2026-01-01T20:00:00Z", { corrigeA: "a" }),
    ]);
    expect(t).toBeNull();
  });
});

describe("validarFichaje", () => {
  const abierto = [f("a", "ingreso", "2026-01-01T08:00:00Z")];

  it("ingreso sin turno es valido", () => {
    expect(validarFichaje([], "ingreso", "obj-1")).toEqual({ ok: true });
  });

  it("ingreso con turno abierto se rechaza", () => {
    expect(validarFichaje(abierto, "ingreso", "obj-1")).toEqual({
      ok: false,
      motivo: "turno_ya_abierto",
    });
  });

  it("egreso sin turno se rechaza", () => {
    expect(validarFichaje([], "egreso", "obj-1")).toEqual({
      ok: false,
      motivo: "sin_turno_abierto",
    });
  });

  it("egreso en otro objetivo se rechaza", () => {
    expect(validarFichaje(abierto, "egreso", "obj-2")).toEqual({
      ok: false,
      motivo: "objetivo_distinto",
    });
  });

  it("egreso en el mismo objetivo es valido", () => {
    expect(validarFichaje(abierto, "egreso", "obj-1")).toEqual({ ok: true });
  });
});
