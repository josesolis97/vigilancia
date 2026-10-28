/**
 * Tras un ingreso se generan las proximas rondas del objetivo para que el guardia
 * las descargue antes de quedar sin senal. Es best-effort: nunca debe romper ni
 * demorar la regla de dominio del fichaje (que ya quedo registrado).
 */
export async function generarRondasTrasIngreso(
  tipo: "ingreso" | "egreso",
  objetivoId: string,
  generar: (objetivoId: string) => Promise<unknown>,
  informar: (error: unknown) => void = (e) =>
    console.error("generacion de rondas tras ingreso", e),
): Promise<void> {
  if (tipo !== "ingreso") return;
  try {
    await generar(objetivoId);
  } catch (error) {
    informar(error);
  }
}
