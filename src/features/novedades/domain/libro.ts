import type { Gravedad } from "./tipo-novedad";

export type NovedadLibro = {
  id: string;
  objetivoId: string;
  objetivoNombre: string;
  /** Autor de la novedad (el guardia). */
  guardiaNombre: string;
  /** Quien la cargo si no fue el autor (correccion de supervisor/admin). */
  registradaPor: string | null;
  tipoNombre: string;
  /** Un tipo desactivado se sigue mostrando en el historial. */
  tipoActivo: boolean;
  gravedad: Gravedad;
  texto: string;
  servidorEn: string;
  dispositivoEn: string;
  corrigeA: string | null;
  adjuntosDeclarados: number;
  adjuntosSubidos: number;
};

/**
 * Cadena de correcciones que contiene a `id`, de la original a la ultima. Si falta un
 * eslabon en `novedades` (p. ej. fuera de la pagina) la cadena se corta ahi.
 */
export function cadenaDe(
  id: string,
  novedades: NovedadLibro[],
): NovedadLibro[] {
  const porId = new Map(novedades.map((n) => [n.id, n]));
  const sucesor = new Map<string, NovedadLibro>();
  for (const n of novedades) if (n.corrigeA) sucesor.set(n.corrigeA, n);

  let actual = porId.get(id);
  if (!actual) return [];
  const subida = new Set<string>([actual.id]);
  while (actual.corrigeA && porId.has(actual.corrigeA)) {
    const previa: NovedadLibro = porId.get(actual.corrigeA)!;
    if (subida.has(previa.id)) break;
    subida.add(previa.id);
    actual = previa;
  }
  const cadena = [actual];
  const visto = new Set<string>([actual.id]);
  for (
    let s = sucesor.get(actual.id);
    s && !visto.has(s.id);
    s = sucesor.get(s.id)
  ) {
    visto.add(s.id);
    cadena.push(s);
  }
  return cadena;
}

export function estaCorregida(
  n: NovedadLibro,
  novedades: NovedadLibro[],
): boolean {
  return novedades.some((o) => o.corrigeA === n.id);
}

export function fotosPendientes(n: NovedadLibro): number {
  return Math.max(0, n.adjuntosDeclarados - n.adjuntosSubidos);
}

export function textoFotos(n: NovedadLibro): string {
  const pend = fotosPendientes(n);
  if (n.adjuntosDeclarados === 0 && n.adjuntosSubidos === 0) return "Sin fotos";
  const total = Math.max(n.adjuntosDeclarados, n.adjuntosSubidos);
  const palabra = total === 1 ? "foto" : "fotos";
  if (pend === 0) return `${n.adjuntosSubidos} ${palabra}`;
  return `${n.adjuntosSubidos} de ${total} ${palabra} (falta subir ${pend})`;
}
