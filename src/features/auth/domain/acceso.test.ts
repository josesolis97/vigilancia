import { describe, expect, it } from "vitest";

import { decidirAcceso, rutaInicial } from "./acceso";

describe("decidirAcceso (R1.1, R1.5)", () => {
  it.each(["/guardia", "/guardia/ronda", "/panel", "/panel/objetivos"])(
    "sin sesion en %s redirige a login",
    (ruta) => {
      expect(decidirAcceso(ruta, null)).toBe("login");
    },
  );

  it("guardia en /panel (y subrutas) es denegado", () => {
    expect(decidirAcceso("/panel", "guardia")).toBe("denegar");
    expect(decidirAcceso("/panel/objetivos", "guardia")).toBe("denegar");
  });

  it.each(["supervisor", "admin"] as const)("%s accede a /panel", (rol) => {
    expect(decidirAcceso("/panel", rol)).toBe("permitir");
  });

  it("guardia accede a /guardia", () => {
    expect(decidirAcceso("/guardia", "guardia")).toBe("permitir");
  });

  it("rutas publicas no requieren sesion", () => {
    expect(decidirAcceso("/", null)).toBe("permitir");
    expect(decidirAcceso("/login", null)).toBe("permitir");
  });

  it("no confunde prefijos parecidos (/panelx no es /panel)", () => {
    expect(decidirAcceso("/panelx", null)).toBe("permitir");
  });
});

describe("rutaInicial", () => {
  it("guardia va a /guardia; supervisor y admin a /panel", () => {
    expect(rutaInicial("guardia")).toBe("/guardia");
    expect(rutaInicial("supervisor")).toBe("/panel");
    expect(rutaInicial("admin")).toBe("/panel");
  });
});
