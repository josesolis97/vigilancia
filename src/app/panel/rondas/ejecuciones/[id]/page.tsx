import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { obtenerEjecucion } from "@/features/rondas/application/consultas-ejecucion";
import { DetalleEjecucion } from "@/features/rondas/ui/detalle-ejecucion";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Ejecución de ronda" };

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  const ejecucion = await obtenerEjecucion(id);
  if (!ejecucion) notFound();
  return <DetalleEjecucion ejecucion={ejecucion} />;
}

function Esqueleto() {
  return (
    <>
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-64 w-full" />
    </>
  );
}

export default function PaginaEjecucion({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido params={params} />
    </Suspense>
  );
}
