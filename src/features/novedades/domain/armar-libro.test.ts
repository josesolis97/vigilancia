import { describe, expect, it } from "vitest";

import { armarLibro, type FilaNovedad } from "./armar-libro";

const fila = (extra: Partial<FilaNovedad> = {}): FilaNovedad => ({
  id: "n1",
  objetivo_id: "o1",
  guardia_id: "g1",
  registrado_por: "g1",
  tipo_novedad_id: "t1",
  gravedad: "alta",
  texto: "Texto",
  servidor_en: "2026-10-22T12:00:00Z",
  dispositivo_en: "2026-10-22T11:59:00Z",
  corrige_a: null,
  adjuntos_declarados: 2,
  ...extra,
});

const ctx = {
  objetivos: new Map([["o1", "Planta Norte"]]),
  tipos: new Map([
    ["t1", { nombre: "Robo", activo: true }],
    ["t2", { nombre: "Ruido (viejo)", activo: false }],
  ]),
  personas: new Map([
    ["g1", "Ana"],
    ["s1", "Sara Supervisora"],
  ]),
  adjuntos: new Map([["n1", 1]]),
};

describe("armarLibro", () => {
  it("resuelve nombres, gravedad congelada y fotos subidas", () => {
    const [n] = armarLibro([fila()], ctx);
    expect(n).toEqual({
      id: "n1",
      objetivoId: "o1",
      objetivoNombre: "Planta Norte",
      guardiaNombre: "Ana",
      registradaPor: null,
      tipoNombre: "Robo",
      tipoActivo: true,
      gravedad: "alta",
      texto: "Texto",
      servidorEn: "2026-10-22T12:00:00Z",
      dispositivoEn: "2026-10-22T11:59:00Z",
      corrigeA: null,
      adjuntosDeclarados: 2,
      adjuntosSubidos: 1,
    });
  });

  it("un tipo desactivado se muestra con su nombre y marcado inactivo (historial)", () => {
    const [n] = armarLibro([fila({ tipo_novedad_id: "t2" })], ctx);
    expect(n.tipoNombre).toBe("Ruido (viejo)");
    expect(n.tipoActivo).toBe(false);
  });

  it("si la carga fue de otra persona (correccion) informa quien", () => {
    const [n] = armarLibro(
      [fila({ registrado_por: "s1", corrige_a: "n0" })],
      ctx,
    );
    expect(n.registradaPor).toBe("Sara Supervisora");
    expect(n.corrigeA).toBe("n0");
  });

  it("sin dato de nombre usa textos neutros y 0 fotos subidas", () => {
    const [n] = armarLibro(
      [
        fila({
          id: "n9",
          objetivo_id: "x",
          guardia_id: "y",
          registrado_por: "z",
          tipo_novedad_id: "w",
        }),
      ],
      ctx,
    );
    expect(n).toMatchObject({
      objetivoNombre: "Objetivo",
      guardiaNombre: "Guardia",
      registradaPor: "Usuario",
      tipoNombre: "Tipo eliminado",
      tipoActivo: false,
      adjuntosSubidos: 0,
    });
  });

  it("conserva el orden recibido", () => {
    const r = armarLibro([fila({ id: "b" }), fila({ id: "a" })], ctx);
    expect(r.map((n) => n.id)).toEqual(["b", "a"]);
  });
});
