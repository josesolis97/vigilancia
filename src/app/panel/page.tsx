import type { Metadata } from "next";
import { Suspense } from "react";

import { obtenerResumen } from "@/features/dashboard/application/resumen";
import { ResumenPanel } from "@/features/dashboard/ui/resumen-panel";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Panel" };

async function Contenido() {
  return <ResumenPanel resumen={await obtenerResumen()} />;
}

function Esqueleto() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}

export default function PaginaPanel() {
  return (
    <>
      <PageHeader
        titulo="Panel"
        descripcion="Resumen de la operación en tiempo real."
      />
      <Suspense fallback={<Esqueleto />}>
        <Contenido />
      </Suspense>
    </>
  );
}
