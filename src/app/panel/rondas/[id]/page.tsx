import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { obtenerPlan } from "@/features/rondas/application/consultas";
import { DetallePlan } from "@/features/rondas/ui/detalle-plan";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Plan de ronda" };

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  const datos = await obtenerPlan(id, new Date());
  if (!datos) notFound();
  return <DetallePlan {...datos} />;
}

function Esqueleto() {
  return (
    <>
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-96 w-full" />
    </>
  );
}

export default function PaginaPlan({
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
