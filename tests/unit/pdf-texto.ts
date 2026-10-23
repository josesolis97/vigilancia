import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/** Texto de cada pagina de un PDF (solo para tests: verifica lo que el lector realmente ve). */
export async function textoPorPagina(bytes: Uint8Array): Promise<string[]> {
  const tarea = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    verbosity: 0,
  });
  const doc = await tarea.promise;
  const paginas: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const contenido = await pagina.getTextContent();
    paginas.push(
      contenido.items
        .map((i) => ("str" in i ? i.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
  }
  await tarea.destroy();
  return paginas;
}

export async function textoDelPdf(bytes: Uint8Array): Promise<string> {
  return (await textoPorPagina(bytes)).join(" ");
}
