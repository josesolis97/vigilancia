import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { registrarEscaneo } from "@/features/rondas/application/acciones-escaneo";
import { obtenerRondaGuardia } from "@/features/rondas/application/consultas-guardia";
import { RondaContainer } from "@/features/rondas/ui/ronda-container";
import { buttonVariants } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Ronda" };

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  const datos = await obtenerRondaGuardia(id);
  if (!datos) notFound();
  return (
    <RondaContainer
      ronda={datos.ronda}
      ahora={new Date().toISOString()}
      tz={datos.tz}
      precisionMaxM={datos.precisionMaxM}
      enviar={registrarEscaneo}
    />
  );
}

function Esqueleto() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-32 rounded-2xl" />
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
    </div>
  );
}

export default function PaginaRonda({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Link
        href="/guardia"
        className={buttonVariants({
          variant: "ghost",
          size: "touch",
          className: "-ml-3 w-fit",
        })}
      >
        <ArrowLeft /> Rondas de hoy
      </Link>
      <Suspense fallback={<Esqueleto />}>
        <Contenido params={params} />
      </Suspense>
    </div>
  );
}
