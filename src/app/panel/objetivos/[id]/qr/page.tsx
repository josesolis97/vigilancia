import { notFound } from "next/navigation";
import { Suspense } from "react";

import { obtenerDetalleObjetivo } from "@/features/objetivos/application/consultas";
import { generarQrSvg } from "@/features/objetivos/domain/qr";
import { BotonImprimir } from "@/features/objetivos/ui/boton-imprimir";
import { APP_URL } from "@/shared/supabase/entorno";

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detalle = await obtenerDetalleObjetivo(id);
  if (!detalle) notFound();
  const activos = detalle.puntos.filter((p) => p.activo);
  const qrs = await Promise.all(
    activos.map(async (p) => ({
      punto: p,
      svg: await generarQrSvg(APP_URL, p.qr_token),
    })),
  );
  return (
    <>
      <h1>QR de {detalle.objetivo.nombre}</h1>
      <BotonImprimir />
      {qrs.length === 0 && <p>No hay puntos activos para imprimir.</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "2rem" }}>
        {qrs.map(({ punto, svg }) => (
          <figure key={punto.id} style={{ width: 220, breakInside: "avoid" }}>
            <div dangerouslySetInnerHTML={{ __html: svg }} />
            <figcaption>{punto.nombre}</figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}

export default function PaginaQr({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main>
      <Suspense fallback={<p>Cargando...</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}
