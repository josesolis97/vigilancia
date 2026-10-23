import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { datosInicioGuardia } from "@/features/offline-sync/application/datos-inicio";
import { InicioGuardia } from "@/features/offline-sync/ui/inicio-guardia";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Fichaje" };

async function Contenido() {
  await connection();
  const datos = await datosInicioGuardia(new Date());
  return <InicioGuardia datos={datos} />;
}

function Esqueleto() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-36 rounded-2xl" />
      <Skeleton className="h-14" />
      <Skeleton className="h-16 rounded-xl" />
    </div>
  );
}

export default function PaginaGuardia() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
