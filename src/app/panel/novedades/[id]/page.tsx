import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { obtenerSesion } from "@/features/auth/application/sesion";
import { detalleNovedad } from "@/features/novedades/application/consultas";
import { DetalleNovedad } from "@/features/novedades/ui/detalle-novedad";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Novedad" };

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  const [detalle, sesion] = await Promise.all([
    detalleNovedad(id),
    obtenerSesion(),
  ]);
  if (!detalle) notFound();
  return (
    <DetalleNovedad
      cadena={detalle.cadena}
      idActual={detalle.idActual}
      tz={detalle.tz}
      fotos={detalle.fotos}
      ubicacion={detalle.ubicacion}
      tipos={detalle.tipos}
      tipoIds={detalle.tipoIds}
      puedeCorregir={sesion?.rol === "supervisor" || sesion?.rol === "admin"}
    />
  );
}

export default function PaginaNovedad({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <>
      <PageHeader
        titulo="Novedad"
        descripcion="Detalle del registro y su cadena de correcciones."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Contenido params={params} />
      </Suspense>
    </>
  );
}
