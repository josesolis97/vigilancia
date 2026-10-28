import { describe, expect, it } from "vitest";

import {
  cadenaDe,
  estaCorregida,
  fotosPendientes,
  textoFotos,
  type NovedadLibro,
} from "./libro";

function nov(id: string, extra: Partial<NovedadLibro> = {}): NovedadLibro {
  return {
    id,
    objetivoId: "o1",
    objetivoNombre: "Planta",
    guardiaNombre: "Ana",
    registradaPor: null,
    tipoNombre: "Robo",
    tipoActivo: true,
    gravedad: "media",
    texto: `texto ${id}`,
    servidorEn: "2026-10-22T12:00:00Z",
    dispositivoEn: "2026-10-22T12:00:00Z",
    corrigeA: null,
    adjuntosDeclarados: 0,
    adjuntosSubidos: 0,
    ...extra,
  };
}

describe("cadenaDe", () => {
  const a = nov("a");
  const b = nov("b", { corrigeA: "a" });
  const c = nov("c", { corrigeA: "b" });
  const otra = nov("z");
  const lista = [c, otra, a, b];

  it.each(["a", "b", "c"])(
    "desde %s devuelve la cadena completa de raiz a punta",
    (id) => {
      expect(cadenaDe(id, lista).map((n) => n.id)).toEqual(["a", "b", "c"]);
    },
  );

  it("una novedad sin correcciones es una cadena de uno", () => {
    expect(cadenaDe("z", lista).map((n) => n.id)).toEqual(["z"]);
  });

  it("id desconocido devuelve vacio", () => {
    expect(cadenaDe("nope", lista)).toEqual([]);
  });

  it("si falta un eslabon (fuera de la pagina) corta ahi", () => {
    expect(cadenaDe("c", [c, a]).map((n) => n.id)).toEqual(["c"]);
  });

  it("no se cuelga ante datos ciclicos", () => {
    const x = nov("x", { corrigeA: "y" });
    const y = nov("y", { corrigeA: "x" });
    expect(cadenaDe("x", [x, y]).length).toBeLessThanOrEqual(2);
  });
});

describe("estaCorregida", () => {
  it("es true solo para las que tienen una correccion", () => {
    const a = nov("a");
    const b = nov("b", { corrigeA: "a" });
    expect(estaCorregida(a, [a, b])).toBe(true);
    expect(estaCorregida(b, [a, b])).toBe(false);
  });
});

describe("fotos", () => {
  it("pendientes = declaradas - subidas, nunca negativo", () => {
    expect(
      fotosPendientes(nov("a", { adjuntosDeclarados: 3, adjuntosSubidos: 1 })),
    ).toBe(2);
    expect(
      fotosPendientes(nov("a", { adjuntosDeclarados: 1, adjuntosSubidos: 1 })),
    ).toBe(0);
    expect(
      fotosPendientes(nov("a", { adjuntosDeclarados: 0, adjuntosSubidos: 2 })),
    ).toBe(0);
  });

  it("textoFotos describe cantidad y pendientes", () => {
    expect(textoFotos(nov("a"))).toBe("Sin fotos");
    expect(
      textoFotos(nov("a", { adjuntosDeclarados: 1, adjuntosSubidos: 1 })),
    ).toBe("1 foto");
    expect(
      textoFotos(nov("a", { adjuntosDeclarados: 2, adjuntosSubidos: 2 })),
    ).toBe("2 fotos");
    expect(
      textoFotos(nov("a", { adjuntosDeclarados: 2, adjuntosSubidos: 1 })),
    ).toBe("1 de 2 fotos (falta subir 1)");
    expect(
      textoFotos(nov("a", { adjuntosDeclarados: 1, adjuntosSubidos: 0 })),
    ).toBe("0 de 1 foto (falta subir 1)");
    // Mas subidas que declaradas (dato inconsistente): se cuenta lo subido.
    expect(
      textoFotos(nov("a", { adjuntosDeclarados: 0, adjuntosSubidos: 1 })),
    ).toBe("1 foto");
  });
});
