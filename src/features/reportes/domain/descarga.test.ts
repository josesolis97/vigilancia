import { describe, expect, it } from "vitest";

import {
  mensajeDeErrorReporte,
  nombreDeContentDisposition,
  rangoPorDefecto,
} from "./descarga";

describe("nombreDeContentDisposition", () => {
  it("lee filename entre comillas", () => {
    expect(
      nombreDeContentDisposition(
        'attachment; filename="reporte-planta-2026-10-01_2026-10-07.pdf"',
        "x.pdf",
      ),
    ).toBe("reporte-planta-2026-10-01_2026-10-07.pdf");
  });

  it("sin cabecera o sin filename: el nombre por defecto", () => {
    expect(nombreDeContentDisposition(null, "x.pdf")).toBe("x.pdf");
    expect(nombreDeContentDisposition("attachment", "x.pdf")).toBe("x.pdf");
  });

  it("descarta nombres hechos solo de puntos", () => {
    for (const malo of ["..", "a..b.pdf", "...", "x..pdf"]) {
      expect(
        nombreDeContentDisposition(`attachment; filename="${malo}"`, "x.pdf"),
      ).toBe("x.pdf");
    }
  });

  it("descarta un nombre con rutas o caracteres raros", () => {
    expect(
      nombreDeContentDisposition(
        'attachment; filename="../../etc/passwd"',
        "x.pdf",
      ),
    ).toBe("x.pdf");
    expect(
      nombreDeContentDisposition('attachment; filename="a b.pdf"', "x.pdf"),
    ).toBe("x.pdf");
  });
});

describe("mensajeDeErrorReporte", () => {
  it("usa el mensaje del servidor en una validacion (400)", () => {
    expect(
      mensajeDeErrorReporte(400, {
        error: "rango_excede_maximo",
        mensaje: "El rango no puede superar los 31 días (pediste 60).",
      }),
    ).toBe("El rango no puede superar los 31 días (pediste 60).");
  });

  it("400 sin mensaje: texto generico de rango", () => {
    expect(mensajeDeErrorReporte(400, {})).toMatch(/fechas/i);
  });

  it("401, 403 y 404 tienen su explicacion", () => {
    expect(mensajeDeErrorReporte(401, {})).toMatch(/sesión/i);
    expect(mensajeDeErrorReporte(403, {})).toMatch(/permiso/i);
    expect(mensajeDeErrorReporte(404, {})).toMatch(/objetivo/i);
  });

  it("otros errores: reintentar", () => {
    expect(mensajeDeErrorReporte(500, {})).toMatch(/reintent/i);
    expect(mensajeDeErrorReporte(502, null)).toMatch(/reintent/i);
  });
});

describe("rangoPorDefecto", () => {
  it("los ultimos 7 dias terminando hoy", () => {
    expect(rangoPorDefecto("2026-10-23")).toEqual({
      desde: "2026-10-17",
      hasta: "2026-10-23",
    });
    expect(rangoPorDefecto("2026-01-03")).toEqual({
      desde: "2025-12-28",
      hasta: "2026-01-03",
    });
  });
});
