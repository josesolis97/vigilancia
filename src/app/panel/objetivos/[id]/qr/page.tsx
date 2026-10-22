import { QrCode } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { obtenerDetalleObjetivo } from "@/features/objetivos/application/consultas";
import { generarQrSvg } from "@/features/objetivos/domain/qr";
import { BotonImprimir } from "@/features/objetivos/ui/boton-imprimir";
import { TarjetaQr } from "@/features/objetivos/ui/tarjeta-qr";
import { APP_URL } from "@/shared/supabase/entorno";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Códigos QR" };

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
      <PageHeader
        className="print:hidden"
        titulo={`QR de ${detalle.objetivo.nombre}`}
        descripcion="Imprimí los códigos en A4 y colocá cada uno en su punto de control. Se imprimen 6 por hoja."
        acciones={qrs.length > 0 ? <BotonImprimir /> : undefined}
      />
      {qrs.length === 0 ? (
        <Card>
          <EmptyState
            icono={QrCode}
            titulo="No hay puntos activos para imprimir"
            descripcion="Activá o agregá puntos de control en el detalle del objetivo."
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-2 print:gap-[6mm]">
          {qrs.map(({ punto, svg }) => (
            <TarjetaQr
              key={punto.id}
              objetivo={detalle.objetivo.nombre}
              punto={punto.nombre}
              svg={svg}
            />
          ))}
        </div>
      )}
    </>
  );
}

export default function PaginaQr({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Contenido params={params} />
    </Suspense>
  );
}
