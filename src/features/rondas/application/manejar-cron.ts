import { createHash, timingSafeEqual } from "node:crypto";

import type { ResultadoGeneracion } from "./generar-ejecuciones";

// Digest de largo fijo: timingSafeEqual exige buffers del mismo tamano y no
// filtra el largo del secreto.
const digest = (v: string) => createHash("sha256").update(v).digest();

function autorizado(cabecera: string | null, secreto: string): boolean {
  if (!cabecera?.startsWith("Bearer ")) return false;
  return timingSafeEqual(digest(cabecera.slice(7)), digest(secreto));
}

/** Endpoint del cron (pg_cron + pg_net): protegido por el secreto compartido CRON_SECRET. */
export async function manejarCronEjecuciones(
  request: Request,
  deps: {
    secreto: string | undefined;
    generar: () => Promise<ResultadoGeneracion>;
  },
): Promise<Response> {
  if (!deps.secreto) {
    return Response.json({ error: "cron no configurado" }, { status: 503 });
  }
  if (!autorizado(request.headers.get("authorization"), deps.secreto)) {
    return Response.json({ error: "no autorizado" }, { status: 401 });
  }
  try {
    return Response.json(await deps.generar());
  } catch (error) {
    console.error("cron ejecuciones", error);
    return Response.json({ error: "error de generacion" }, { status: 500 });
  }
}
