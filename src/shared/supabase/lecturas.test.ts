import { describe, expect, it, vi } from "vitest";

import {
  completarCadena,
  exigir,
  LOTE,
  PAGINA,
  porLotes,
  traerTodo,
} from "./lecturas";

describe("exigir", () => {
  it("devuelve las filas o [] si no hay datos", () => {
    expect(exigir({ data: [{ id: 1 }], error: null })).toEqual([{ id: 1 }]);
    expect(exigir({ data: null, error: null })).toEqual([]);
  });

  it("propaga el error de la consulta", () => {
    expect(() => exigir({ data: null, error: { message: "boom" } })).toThrow(
      "boom",
    );
  });
});

describe("traerTodo (paginacion de PostgREST)", () => {
  const fuente = (total: number) =>
    vi.fn(async (desde: number, hasta: number) => ({
      data: Array.from(
        { length: Math.max(0, Math.min(total - 1, hasta) - desde + 1) },
        (_, i) => ({ id: desde + i }),
      ),
      error: null,
    }));

  it("una sola pagina si trae menos del tope", async () => {
    const f = fuente(10);
    const filas = await traerTodo(f);
    expect(filas).toHaveLength(10);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith(0, PAGINA - 1);
  });

  it("pide paginas hasta que una viene incompleta", async () => {
    const f = fuente(PAGINA * 2 + 5);
    const filas = await traerTodo(f);
    expect(filas).toHaveLength(PAGINA * 2 + 5);
    expect(f).toHaveBeenCalledTimes(3);
    expect(f).toHaveBeenNthCalledWith(2, PAGINA, PAGINA * 2 - 1);
  });

  it("un multiplo exacto pide una pagina vacia de mas para confirmar el final", async () => {
    const f = fuente(PAGINA);
    expect(await traerTodo(f)).toHaveLength(PAGINA);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("propaga errores", async () => {
    await expect(
      traerTodo(async () => ({ data: null, error: { message: "fallo" } })),
    ).rejects.toThrow("fallo");
  });
});

describe("porLotes", () => {
  it("parte los ids en lotes de LOTE, sin duplicados", async () => {
    const ids = Array.from({ length: LOTE * 2 + 1 }, (_, i) => `id${i}`);
    const lotes: string[][] = [];
    const filas = await porLotes([...ids, ...ids.slice(0, 5)], async (lote) => {
      lotes.push(lote);
      return lote.map((id) => ({ id }));
    });
    expect(lotes.map((l) => l.length)).toEqual([LOTE, LOTE, 1]);
    expect(filas).toHaveLength(ids.length);
  });

  it("sin ids no consulta", async () => {
    const consulta = vi.fn(async () => []);
    expect(await porLotes([], consulta)).toEqual([]);
    expect(consulta).not.toHaveBeenCalled();
  });
});

describe("completarCadena", () => {
  type F = Record<string, unknown>;
  const base: F[] = [
    { id: "b", corrige_a: "a" },
    { id: "c", corrige_a: "b" },
  ];
  const todas: F[] = [
    { id: "a", corrige_a: null },
    { id: "b", corrige_a: "a" },
    { id: "c", corrige_a: "b" },
    { id: "d", corrige_a: "c" },
  ];
  const porId = async (ids: string[]) =>
    todas.filter((f) => ids.includes(f.id as string));
  const correcciones = async (ids: string[]) =>
    todas.filter((f) => ids.includes(f.corrige_a as string));

  it("agrega originales y correcciones aunque esten fuera de la lista inicial", async () => {
    const r = await completarCadena(base, porId, correcciones);
    expect(r.map((f) => f.id).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("no duplica filas ya presentes", async () => {
    const r = await completarCadena(todas, porId, correcciones);
    expect(r).toHaveLength(4);
  });

  it("sin filas iniciales no consulta", async () => {
    const p = vi.fn(porId);
    expect(await completarCadena([], p, correcciones)).toEqual([]);
    expect(p).not.toHaveBeenCalled();
  });

  it("corta ante datos ciclicos en lugar de iterar sin fin", async () => {
    const ciclo: F[] = [
      { id: "x", corrige_a: "y" },
      { id: "y", corrige_a: "x" },
    ];
    const r = await completarCadena(
      [ciclo[0]],
      async (ids) => ciclo.filter((f) => ids.includes(f.id as string)),
      async (ids) => ciclo.filter((f) => ids.includes(f.corrige_a as string)),
    );
    expect(r.map((f) => f.id).sort()).toEqual(["x", "y"]);
  });
});
