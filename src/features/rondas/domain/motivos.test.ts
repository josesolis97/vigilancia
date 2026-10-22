import { describe, expect, it } from "vitest";

import { textoMotivo, tituloResultado } from "./motivos";
import type { MotivoInvalido } from "./validar-escaneo";

describe("textoMotivo", () => {
  const motivos: MotivoInvalido[] = [
    "token_desconocido",
    "sin_turno",
    "objetivo_incorrecto",
    "punto_ajeno",
    "fuera_de_radio",
    "precision_baja",
    "fuera_de_ventana",
    "duplicado_punto",
    "orden_incorrecto",
  ];

  it.each(motivos)(
    "%s tiene una explicacion en espanol, distinta de las demas",
    (m) => {
      const t = textoMotivo(m);
      expect(t.length).toBeGreaterThan(15);
      expect(t).not.toContain("_");
    },
  );

  it("cada motivo tiene un texto unico", () => {
    expect(new Set(motivos.map((m) => textoMotivo(m))).size).toBe(
      motivos.length,
    );
  });

  it("fuera_de_radio incluye la distancia redondeada y el radio si se conocen", () => {
    expect(
      textoMotivo("fuera_de_radio", { distanciaM: 47.6, radioM: 30 }),
    ).toBe("Estás a 48 m del punto; tenés que estar a menos de 30 m.");
  });

  it("precision_baja incluye la precision y el maximo si se conocen", () => {
    expect(
      textoMotivo("precision_baja", { precisionM: 80.4, precisionMaxM: 50 }),
    ).toContain("80 m");
    expect(
      textoMotivo("precision_baja", { precisionM: 80.4, precisionMaxM: 50 }),
    ).toContain("50 m");
  });
});

describe("tituloResultado", () => {
  it("valido", () => {
    expect(tituloResultado(true)).toBe("Punto registrado");
  });
  it("invalido", () => {
    expect(tituloResultado(false)).toBe("Escaneo no válido");
  });
});
