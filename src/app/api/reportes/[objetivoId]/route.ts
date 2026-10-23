import { esRolUsuario } from "@/features/auth/domain/acceso";
import { cargarDatosReporte } from "@/features/reportes/application/consulta-reporte";
import { renderizarPdf } from "@/features/reportes/application/generar-pdf";
import { obtenerLogoPdf } from "@/features/reportes/application/logo";
import { manejarReporte } from "@/features/reportes/application/manejar-reporte";
import { crearClienteServidor } from "@/shared/supabase/servidor";

// Sin `export const runtime`: con Cache Components Next 16 no admite esa opcion y corre en
// Node.js por defecto, que es lo que necesita @react-pdf/renderer.

// GET /api/reportes/[objetivoId]?desde=AAAA-MM-DD&hasta=AAAA-MM-DD  (R8.1)
// Todo corre con la SESION del usuario (cookies): RLS decide que ve; nunca service_role.
export async function GET(
  request: Request,
  contexto: { params: Promise<{ objetivoId: string }> },
) {
  const { objetivoId } = await contexto.params;
  const supabase = await crearClienteServidor();
  return manejarReporte(request, objetivoId, {
    rol: async () => {
      const { data } = await supabase.auth.getClaims();
      const rol = data?.claims?.rol;
      return esRolUsuario(rol) ? rol : null;
    },
    cargar: (peticion) => cargarDatosReporte(supabase, peticion),
    renderizar: async (modelo) =>
      renderizarPdf(modelo, await obtenerLogoPdf(supabase)),
    ahora: () => new Date(),
  });
}
