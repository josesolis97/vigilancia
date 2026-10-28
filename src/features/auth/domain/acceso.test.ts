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

  it("con clave por cambiar, todos van a /cambiar-clave", () => {
    for (const rol of ["guardia", "supervisor", "admin"] as const) {
      expect(rutaInicial(rol, true)).toBe("/cambiar-clave");
    }
    expect(rutaInicial("guardia", false)).toBe("/guardia");
  });
});

describe("clave por cambiar (debe_cambiar_clave)", () => {
  it.each(["/guardia", "/guardia/rondas/1", "/panel", "/panel/objetivos"])(
    "redirige %s a /cambiar-clave sin importar el rol",
    (ruta) => {
      for (const rol of ["guardia", "supervisor", "admin"] as const) {
        expect(decidirAcceso(ruta, rol, true)).toBe("cambiar-clave");
      }
    },
  );

  it("sin sesion sigue yendo a login", () => {
    expect(decidirAcceso("/panel", null, true)).toBe("login");
  });

  it("/cambiar-clave exige sesion pero acepta a cualquier rol, con o sin marca", () => {
    expect(decidirAcceso("/cambiar-clave", null)).toBe("login");
    for (const rol of ["guardia", "supervisor", "admin"] as const) {
      expect(decidirAcceso("/cambiar-clave", rol, false)).toBe("permitir");
      expect(decidirAcceso("/cambiar-clave", rol, true)).toBe("permitir");
    }
  });

  it("sin marca, el comportamiento anterior no cambia", () => {
    expect(decidirAcceso("/panel", "guardia", false)).toBe("denegar");
    expect(decidirAcceso("/panel", "admin", false)).toBe("permitir");
  });
});

describe("/panel/usuarios es solo para admin", () => {
  it("supervisor es denegado en /panel/usuarios y subrutas", () => {
    expect(decidirAcceso("/panel/usuarios", "supervisor")).toBe("denegar");
    expect(decidirAcceso("/panel/usuarios/x", "supervisor")).toBe("denegar");
  });

  it("admin accede", () => {
    expect(decidirAcceso("/panel/usuarios", "admin")).toBe("permitir");
  });

  it("no confunde prefijos parecidos", () => {
    expect(decidirAcceso("/panel/usuariosx", "supervisor")).toBe("permitir");
  });
});

describe("/panel/plataforma es solo para el operador de la plataforma", () => {
  it("sin el claim plataforma se deniega, aunque sea admin", () => {
    expect(decidirAcceso("/panel/plataforma", "admin")).toBe("denegar");
    expect(decidirAcceso("/panel/plataforma/x", "supervisor")).toBe("denegar");
  });

  it("con el claim accede", () => {
    expect(decidirAcceso("/panel/plataforma", "admin", false, true)).toBe(
      "permitir",
    );
  });

  it("la clave temporal sigue mandando primero", () => {
    expect(decidirAcceso("/panel/plataforma", "admin", true, true)).toBe(
      "cambiar-clave",
    );
  });
});
