import { describe, expect, it } from "vitest";

import manifest from "./manifest";

describe("manifest de la PWA (R6.1: instalable)", () => {
  const m = manifest();

  it("cumple lo minimo para ser instalable", () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/guardia");
    expect(m.scope).toBe("/");
    expect(m.lang).toBe("es-AR");
  });

  it("incluye iconos PNG de 192 y 512 y uno maskable", () => {
    const iconos = m.icons ?? [];
    const tam = (s: string) => iconos.filter((i) => i.sizes === s);
    expect(tam("192x192").some((i) => i.type === "image/png")).toBe(true);
    expect(tam("512x512").some((i) => i.type === "image/png")).toBe(true);
    expect(iconos.some((i) => i.purpose === "maskable")).toBe(true);
  });

  it("los colores salen del tema de la app", () => {
    expect(m.theme_color).toBe("#1e3a5f");
    expect(m.background_color).toBeTruthy();
  });
});
