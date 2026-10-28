import { describe, expect, it } from "vitest";

import {
  ITEMS_PANEL,
  esRutaActiva,
  migasDe,
  itemsVisibles,
} from "./navegacion";

describe("migasDe", () => {
  it("el inicio del panel tiene una sola miga", () => {
    expect(migasDe("/panel")).toEqual([{ etiqueta: "Inicio", href: "/panel" }]);
  });

  it("lista de objetivos: Inicio > Objetivos", () => {
    expect(migasDe("/panel/objetivos")).toEqual([
      { etiqueta: "Inicio", href: "/panel" },
      { etiqueta: "Objetivos", href: "/panel/objetivos" },
    ]);
  });

  it("detalle con id dinamico se muestra como Detalle", () => {
    const migas = migasDe(
      "/panel/objetivos/0b7d5c1e-aaaa-bbbb-cccc-1234567890ab",
    );
    expect(migas.map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Objetivos",
      "Detalle",
    ]);
    expect(migas[2].href).toBe(
      "/panel/objetivos/0b7d5c1e-aaaa-bbbb-cccc-1234567890ab",
    );
  });

  it("la pagina de QR agrega Códigos QR", () => {
    const migas = migasDe("/panel/objetivos/abc/qr");
    expect(migas.map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Objetivos",
      "Detalle",
      "Códigos QR",
    ]);
  });

  it("rondas: una ejecucion es Rondas > Ejecuciones > Detalle", () => {
    expect(
      migasDe("/panel/rondas/ejecuciones/abc-123").map((m) => m.etiqueta),
    ).toEqual(["Inicio", "Rondas", "Ejecuciones", "Detalle"]);
  });

  it("rondas: el plan se muestra como Detalle y /nuevo como Nuevo plan", () => {
    expect(migasDe("/panel/rondas/abc-123").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Rondas",
      "Detalle",
    ]);
    expect(migasDe("/panel/rondas/nuevo").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Rondas",
      "Nuevo plan",
    ]);
  });

  it("configuracion/marca", () => {
    expect(
      migasDe("/panel/configuracion/marca").map((m) => m.etiqueta),
    ).toEqual(["Inicio", "Configuración", "Marca"]);
  });

  it("ignora barra final y segmentos desconocidos se capitalizan", () => {
    expect(migasDe("/panel/objetivos/").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Objetivos",
    ]);
    expect(migasDe("/panel/algo-nuevo").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Algo nuevo",
    ]);
  });
});

describe("esRutaActiva", () => {
  it("Inicio solo coincide exacto", () => {
    expect(esRutaActiva("/panel", "/panel")).toBe(true);
    expect(esRutaActiva("/panel/objetivos", "/panel")).toBe(false);
  });

  it("una seccion esta activa en sus subrutas", () => {
    expect(esRutaActiva("/panel/objetivos/x/qr", "/panel/objetivos")).toBe(
      true,
    );
    expect(esRutaActiva("/panel/objetivosx", "/panel/objetivos")).toBe(false);
  });
});

describe("itemsVisibles", () => {
  it("Plataforma solo la ve el operador de la plataforma", () => {
    const etiquetas = (plataforma: boolean) =>
      itemsVisibles(ITEMS_PANEL, "admin", plataforma).map((i) => i.etiqueta);
    expect(etiquetas(false)).not.toContain("Plataforma");
    expect(etiquetas(true)).toContain("Plataforma");
    expect(
      itemsVisibles(ITEMS_PANEL, "supervisor", true).map((i) => i.etiqueta),
    ).toContain("Plataforma");
  });

  it("Configuracion solo la ve el admin", () => {
    const etiquetas = (rol: "admin" | "supervisor") =>
      itemsVisibles(ITEMS_PANEL, rol).map((i) => i.etiqueta);
    expect(etiquetas("admin")).toContain("Configuración");
    expect(etiquetas("supervisor")).not.toContain("Configuración");
  });

  it("Usuarios solo lo ve el admin, y es un enlace habilitado", () => {
    const etiquetas = (rol: "admin" | "supervisor") =>
      itemsVisibles(ITEMS_PANEL, rol).map((i) => i.etiqueta);
    expect(etiquetas("admin")).toContain("Usuarios");
    expect(etiquetas("supervisor")).not.toContain("Usuarios");
    expect(ITEMS_PANEL.find((i) => i.etiqueta === "Usuarios")).toMatchObject({
      href: "/panel/usuarios",
      habilitado: true,
      soloAdmin: true,
    });
  });

  it("Fichajes esta habilitado para supervisor y admin", () => {
    const item = ITEMS_PANEL.find((i) => i.etiqueta === "Fichajes");
    expect(item).toMatchObject({ href: "/panel/fichajes", habilitado: true });
    expect(item?.soloAdmin).toBeFalsy();
  });

  it("no queda ningun modulo deshabilitado", () => {
    expect(ITEMS_PANEL.filter((i) => !i.habilitado)).toEqual([]);
  });
});

describe("migas de usuarios y fichajes", () => {
  it("usuarios", () => {
    expect(migasDe("/panel/usuarios").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Usuarios",
    ]);
  });

  it("fichajes", () => {
    expect(migasDe("/panel/fichajes").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Fichajes",
    ]);
  });
});

describe("novedades", () => {
  it("el item Novedades esta habilitado y apunta al libro", () => {
    const item = ITEMS_PANEL.find((i) => i.etiqueta === "Novedades");
    expect(item).toMatchObject({ href: "/panel/novedades", habilitado: true });
  });

  it("el detalle de una novedad es Novedades > Detalle", () => {
    expect(migasDe("/panel/novedades/abc-123").map((m) => m.etiqueta)).toEqual([
      "Inicio",
      "Novedades",
      "Detalle",
    ]);
  });
});
