import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  ejecucionesDeHoy,
  listarPlanes,
} from "@/features/rondas/application/consultas";
import { ListaPlanes } from "@/features/rondas/ui/lista-planes";
import { RondasDeHoy } from "@/features/rondas/ui/rondas-de-hoy";
import { buttonVariants } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Rondas" };

async function Contenido() {
  // cacheComponents: la hora actual solo puede leerse tras un acceso dinamico.
  await connection();
  const ahora = new Date();
  const [hoy, planes] = await Promise.all([
    ejecucionesDeHoy(ahora),
    listarPlanes(ahora),
  ]);
  return (
    <>
      <PageHeader
        titulo="Rondas"
        descripcion="Planes de ronda por objetivo y las ejecuciones programadas para hoy."
        acciones={
          <Link href="/panel/rondas/nuevo" className={buttonVariants()}>
            <Plus className="size-4" /> Nuevo plan
          </Link>
        }
      />
      <RondasDeHoy ejecuciones={hoy} />
      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">
          Planes por objetivo
        </h2>
        <ListaPlanes planes={planes} />
      </div>
    </>
  );
}

function Esqueleto() {
  return (
    <>
      <PageHeader titulo="Rondas" />
      <Skeleton className="h-56 w-full" />
      <Skeleton className="h-64 w-full" />
    </>
  );
}

export default function PaginaRondas() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
