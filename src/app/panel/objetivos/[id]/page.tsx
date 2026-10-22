import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { obtenerDetalleObjetivo } from "@/features/objetivos/application/consultas";
import { DetalleObjetivo } from "@/features/objetivos/ui/detalle-objetivo";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Detalle de objetivo" };

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const [detalle, { data }] = await Promise.all([
    obtenerDetalleObjetivo(id),
    supabase.auth.getClaims(),
  ]);
  if (!detalle) notFound();
  return (
    <DetalleObjetivo {...detalle} esAdmin={data?.claims?.rol === "admin"} />
  );
}

function Esqueleto() {
  return (
    <>
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-64 w-full" />
    </>
  );
}

export default function PaginaObjetivo({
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
