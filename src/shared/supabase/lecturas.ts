/**
 * Utilidades de lectura para consultas con la sesion del usuario (RLS): paginacion de PostgREST
 * (max_rows = 1000), consultas `.in()` por lotes (largo de URL) y completado de cadenas de
 * correccion (`corrige_a`). Sin dependencias del cliente: reciben funciones que consultan.
 */

export type Fila = Record<string, unknown>;
export type Resultado = {
  data: Fila[] | null;
  error: { message: string } | null;
};

export const PAGINA = 1000; // tope de filas por respuesta de PostgREST
export const LOTE = 100; // ids por filtro .in() (largo de URL)
export const MAX_PASOS_CADENA = 20;

const texto = (v: unknown, defecto = "") =>
  typeof v === "string" ? v : defecto;

export function exigir(r: Resultado): Fila[] {
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
}

/** Todas las filas de una consulta ordenada, pagina a pagina. */
export async function traerTodo(
  consulta: (desde: number, hasta: number) => PromiseLike<Resultado>,
): Promise<Fila[]> {
  const todas: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const pagina = exigir(await consulta(desde, desde + PAGINA - 1));
    todas.push(...pagina);
    if (pagina.length < PAGINA) return todas;
  }
}

export async function porLotes(
  ids: string[],
  consulta: (lote: string[]) => Promise<Fila[]>,
): Promise<Fila[]> {
  const unicos = [...new Set(ids)];
  const filas: Fila[] = [];
  for (let i = 0; i < unicos.length; i += LOTE) {
    filas.push(...(await consulta(unicos.slice(i, i + LOTE))));
  }
  return filas;
}

/**
 * Agrega a `inicial` las filas encadenadas por `corrige_a` (originales y correcciones, a
 * cualquier profundidad) aunque caigan fuera del rango: una correccion se explica con su
 * original y al reves.
 */
export async function completarCadena(
  inicial: Fila[],
  traerPorId: (ids: string[]) => Promise<Fila[]>,
  traerCorrecciones: (ids: string[]) => Promise<Fila[]>,
): Promise<Fila[]> {
  const todas = new Map(inicial.map((f) => [texto(f.id), f]));
  let nuevas = inicial;
  for (let paso = 0; paso < MAX_PASOS_CADENA && nuevas.length > 0; paso++) {
    const originales = nuevas.flatMap((f) =>
      typeof f.corrige_a === "string" && !todas.has(f.corrige_a)
        ? [f.corrige_a]
        : [],
    );
    const [previas, posteriores] = await Promise.all([
      originales.length ? traerPorId(originales) : Promise.resolve([]),
      traerCorrecciones(nuevas.map((f) => texto(f.id))),
    ]);
    nuevas = [...previas, ...posteriores].filter(
      (f) => !todas.has(texto(f.id)),
    );
    for (const f of nuevas) todas.set(texto(f.id), f);
  }
  return [...todas.values()];
}
