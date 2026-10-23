import { renderToBuffer } from "@react-pdf/renderer";

import type { ModeloReporte } from "../domain/reporte";
import { DocumentoReporte, type LogoPdf } from "../ui/documento-reporte";

/** Dibuja el modelo en un PDF (Node). Devuelve los bytes del archivo. */
export async function renderizarPdf(
  modelo: ModeloReporte,
  logo: LogoPdf | null,
): Promise<Uint8Array> {
  const buffer = await renderToBuffer(
    <DocumentoReporte modelo={modelo} logo={logo} />,
  );
  return new Uint8Array(buffer);
}
