import { describe, expect, it } from "vitest";

import { cn } from "./utils";
import { iniciales } from "./texto";

describe("iniciales", () => {
  it("toma la inicial de las dos primeras palabras en mayuscula", () => {
    expect(iniciales("juan perez gomez")).toBe("JP");
  });

  it("con una sola palabra devuelve una letra", () => {
    expect(iniciales("Admin")).toBe("A");
  });

  it("ignora espacios sobrantes y vacio devuelve signo de pregunta", () => {
    expect(iniciales("  ana   luz ")).toBe("AL");
    expect(iniciales("   ")).toBe("?");
  });
});

describe("cn", () => {
  it("resuelve conflictos de Tailwind a favor de la ultima clase", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("ignora valores falsos", () => {
    expect(cn("a", false && "b", undefined, "c")).toBe("a c");
  });
});
