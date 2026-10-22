import type { NovedadLibro } from "./libro";
import type { Gravedad } from "./tipo-novedad";

/** Fila cruda de `novedad` tal como la devuelve la consulta. */
export type FilaNovedad = {
  id: string;
  objetivo_id: string;
  guardia_id: string;
  registrado_por: string;
  tipo_novedad_id: string;
  gravedad: Gravedad;
  texto: string;
  servidor_en: string;
  dispositivo_en: string;
  corrige_a: string | null;
  adjuntos_declarados: number;
};

export type ContextoLibro = {
  objetivos: Map<string, string>;
  tipos: Map<string, { nombre: string; activo: boolean }>;
  personas: Map<string, string>;
  /** Cantidad de fotos ya subidas (novedad_adjunto) por novedad. */
  adjuntos: Map<string, number>;
};

/** Une las filas con los nombres de objetivo, tipo y personas. Conserva el orden. */
export function armarLibro(
  filas: FilaNovedad[],
  ctx: ContextoLibro,
): NovedadLibro[] {
  return filas.map((f) => {
    const tipo = ctx.tipos.get(f.tipo_novedad_id);
    return {
      id: f.id,
      objetivoId: f.objetivo_id,
      objetivoNombre: ctx.objetivos.get(f.objetivo_id) ?? "Objetivo",
      guardiaNombre: ctx.personas.get(f.guardia_id) ?? "Guardia",
      registradaPor:
        f.registrado_por === f.guardia_id
          ? null
          : (ctx.personas.get(f.registrado_por) ?? "Usuario"),
      tipoNombre: tipo?.nombre ?? "Tipo eliminado",
      tipoActivo: tipo?.activo ?? false,
      gravedad: f.gravedad,
      texto: f.texto,
      servidorEn: f.servidor_en,
      dispositivoEn: f.dispositivo_en,
      corrigeA: f.corrige_a,
      adjuntosDeclarados: f.adjuntos_declarados,
      adjuntosSubidos: ctx.adjuntos.get(f.id) ?? 0,
    };
  });
}
