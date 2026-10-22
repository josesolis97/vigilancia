import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { libroDelPanel } from "@/features/novedades/application/consultas";
import { LibroPanel } from "@/features/novedades/ui/libro-panel";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Novedades" };

type Busqueda = Promise<{
  objetivo?: string;
  gravedad?: string;
  pagina?: string;
}>;

async function Contenido({ busqueda }: { busqueda: Busqueda }) {
  const q = await busqueda;
  await connection();
  const libro = await libroDelPanel({
    objetivoId: q.objetivo,
    gravedad: q.gravedad,
    pagina: Number(q.pagina) || 1,
  });
  return (
    <LibroPanel
      novedades={libro.novedades}
      corregidas={libro.corregidas}
      objetivos={libro.objetivos}
      filtro={{ objetivoId: q.objetivo, gravedad: q.gravedad }}
      tz={libro.tz}
      pagina={libro.pagina}
      hayMas={libro.hayMas}
    />
  );
}

export default function PaginaNovedades({
  searchParams,
}: {
  searchParams: Busqueda;
}) {
  return (
    <>
      <PageHeader
        titulo="Novedades"
        descripcion="Libro de novedades de todos los objetivos, de la más reciente a la más antigua. Los registros no se modifican: las correcciones quedan vinculadas."
      />
      <Suspense
        fallback={
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-96 w-full" />
          </>
        }
      >
        <Contenido busqueda={searchParams} />
      </Suspense>
    </>
  );
}
