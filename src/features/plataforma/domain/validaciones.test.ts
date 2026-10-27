import { describe, expect, it } from "vitest";

import { validarNuevaEmpresa } from "./validaciones";

describe("validarNuevaEmpresa", () => {
  it("normaliza nombre y email", () => {
    expect(
      validarNuevaEmpresa({
        nombre: "  Seguridad   Norte ",
        adminNombre: "Ana Pérez",
        adminEmail: " Ana@Norte.COM ",
      }),
    ).toEqual({
      ok: true,
      valor: {
        nombre: "Seguridad Norte",
        adminNombre: "Ana Pérez",
        adminEmail: "ana@norte.com",
      },
    });
  });

  it("informa cada campo invalido", () => {
    const r = validarNuevaEmpresa({ nombre: "x", adminEmail: "no-es-email" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errores).sort()).toEqual([
      "adminEmail",
      "adminNombre",
      "nombre",
    ]);
  });
});
