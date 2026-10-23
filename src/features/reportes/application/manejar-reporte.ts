import type { RolUsuario } from "@/features/auth/domain/acceso";
import { validarRango } from "@/shared/tiempo/rango";

import { nombreArchivoReporte } from "../domain/nombre-archivo";
import {
  armarReporte,
  type DatosReporte,
  type ModeloReporte,
} from "../domain/reporte";
import type { PeticionReporte } from "./consulta-reporte";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DepsReporte = {
  /** Rol del claim del JWT de la sesion (null = sin sesion). */
  rol: () => Promise<RolUsuario | null>;
  /** Lectura con la sesion del usuario (RLS). null = el objetivo no existe o es de otra empresa. */
  cargar: (p: PeticionReporte) => Promise<DatosReporte | null>;
  renderizar: (modelo: ModeloReporte) => Promise<Uint8Array>;
  ahora: () => Date;
};

const json = (cuerpo: Record<string, string>, status: number) =>
  Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/reportes/[objetivoId]?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (R8.1, R8.3, R8.5).
 * Solo supervisor/admin; un guardia se rechaza ANTES de validar o consultar nada. El
 * objetivo se resuelve con la sesion del usuario: uno de otra empresa no existe para el.
 */
export async function manejarReporte(
  request: Request,
  objetivoId: string,
  deps: DepsReporte,
): Promise<Response> {
  const rol = await deps.rol();
  if (rol === null) return json({ error: "no_autenticado" }, 401);
  if (rol === "guardia") return json({ error: "prohibido" }, 403);

  if (!UUID.test(objetivoId)) return json({ error: "no_encontrado" }, 404);

  const url = new URL(request.url);
  const desde = url.searchParams.get("desde") ?? "";
  const hasta = url.searchParams.get("hasta") ?? "";
  const rango = validarRango(desde, hasta);
  if (!rango.ok) {
    return json({ error: rango.error, mensaje: rango.mensaje }, 400);
  }

  try {
    const datos = await deps.cargar({ objetivoId, desde, hasta });
    if (!datos) return json({ error: "no_encontrado" }, 404);

    const modelo = armarReporte(datos, deps.ahora());
    const pdf = await deps.renderizar(modelo);
    const archivo = nombreArchivoReporte(datos.objetivo.nombre, desde, hasta);
    return new Response(pdf as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${archivo}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("reporte pdf", error);
    return json({ error: "error_de_reporte" }, 500);
  }
}
