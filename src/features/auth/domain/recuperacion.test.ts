import { describe, expect, it } from "vitest";

import { esSesionDeRecuperacion, normalizarEmail } from "./recuperacion";

const AHORA = 1_800_000_000;

describe("esSesionDeRecuperacion", () => {
  it("acepta una sesion otp reciente", () => {
    expect(
      esSesionDeRecuperacion([{ method: "otp", timestamp: AHORA - 60 }], AHORA),
    ).toBe(true);
  });

  it("rechaza una sesion de login con clave", () => {
    expect(
      esSesionDeRecuperacion(
        [{ method: "password", timestamp: AHORA - 10 }],
        AHORA,
      ),
    ).toBe(false);
  });

  it("rechaza una sesion otp vencida", () => {
    expect(
      esSesionDeRecuperacion(
        [{ method: "otp", timestamp: AHORA - 16 * 60 }],
        AHORA,
      ),
    ).toBe(false);
  });

  it.each([undefined, null, "otp", {}, [{}], [{ method: "otp" }]])(
    "rechaza amr invalido %j",
    (amr) => {
      expect(esSesionDeRecuperacion(amr, AHORA)).toBe(false);
    },
  );
});

describe("normalizarEmail", () => {
  it("recorta y pasa a minusculas", () => {
    expect(normalizarEmail("  Ana@Empresa.COM ")).toBe("ana@empresa.com");
  });

  it.each(["", "ana", "ana@", "a b@c.com", 42, null])("rechaza %j", (crudo) => {
    expect(normalizarEmail(crudo)).toBeNull();
  });
});
