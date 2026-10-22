import { MAX_FOTOS } from "./foto";
import { tiposSeleccionables } from "./tipo-novedad";

export const TEXTO_MAX = 2000;

export type DatosNovedad = { tipoId: string; texto: string; fotos: number };

export type ResultadoNovedad =
  | { ok: true; valor: DatosNovedad }
  | { ok: false; errores: Record<string, string> };

type TipoElegible = {
  id: string;
  nombre: string;
  activo: boolean;
  requiere_foto: boolean;
};

/** Prevalidacion del formulario del guardia; el servidor (RPC) repite todas las reglas. */
export function validarNovedad(
  d: DatosNovedad,
  tipos: readonly TipoElegible[],
): ResultadoNovedad {
  const errores: Record<string, string> = {};
  const tipo = tiposSeleccionables(tipos).find((t) => t.id === d.tipoId);
  if (!tipo) errores.tipo = "Elegí el tipo de novedad.";
  const texto = d.texto.trim();
  if (!texto) errores.texto = "Contá qué pasó.";
  else if (texto.length > TEXTO_MAX) {
    errores.texto = `El texto admite hasta ${TEXTO_MAX} caracteres.`;
  }
  if (d.fotos > MAX_FOTOS)
    errores.fotos = `Podés adjuntar hasta ${MAX_FOTOS} fotos.`;
  else if (tipo?.requiere_foto && d.fotos < 1) {
    errores.fotos = "Este tipo de novedad exige al menos una foto.";
  }
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { tipoId: d.tipoId, texto, fotos: d.fotos } };
}

export type ResultadoCorreccion =
  | { ok: true; valor: { tipoId: string; texto: string } }
  | { ok: false; errores: Record<string, string> };

/** Correccion de supervisor/admin: puede conservar un tipo ya desactivado, por eso no filtra. */
export function validarCorreccion(d: {
  tipoId: string;
  texto: string;
}): ResultadoCorreccion {
  const errores: Record<string, string> = {};
  if (!d.tipoId) errores.tipo = "Elegí el tipo de novedad.";
  const texto = d.texto.trim();
  if (!texto) errores.texto = "Contá qué pasó.";
  else if (texto.length > TEXTO_MAX) {
    errores.texto = `El texto admite hasta ${TEXTO_MAX} caracteres.`;
  }
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { tipoId: d.tipoId, texto } };
}
