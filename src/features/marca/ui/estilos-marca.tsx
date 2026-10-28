import { cssDeMarca, type MarcaConfig } from "../domain/tema";

/**
 * Inyecta las variables CSS de la marca de la empresa. El texto sale de
 * cssDeMarca(): solo colores #RRGGBB validados, sin texto libre.
 */
export function EstilosMarca({ marca }: { marca: MarcaConfig | null }) {
  const css = cssDeMarca(marca);
  if (!css) return null;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
