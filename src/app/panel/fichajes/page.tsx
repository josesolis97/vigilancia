import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { cargarPanelFichajes } from "@/features/fichaje/application/consulta-panel";
import {
  parsearFiltros,
  TAMANO_PAGINA,
  type FiltrosFichajes as Filtros,
} from "@/features/fichaje/domain/panel";
import { FiltrosFichajes } from "@/features/fichaje/ui/filtros-fichajes";
import { ListaTurnos } from "@/features/fichaje/ui/lista-turnos";
import { PaginacionFichajes } from "@/features/fichaje/ui/paginacion-fichajes";
import { tzDeEmpresa } from "@/features/dashboard/application/consultas";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { diaLocal } from "@/shared/tiempo/rango";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Fichajes" };

type Busqueda = Promise<Record<string, string | string[] | undefined>>;

function hrefDe(f: Filtros) {
  return (pagina: number) => {
    const q = new URLSearchParams({ desde: f.desde, hasta: f.hasta });
    if (f.objetivoId) q.set("objetivo", f.objetivoId);
    if (f.guardiaId) q.set("guardia", f.guardiaId);
    q.set("pagina", String(pagina));
    return `/panel/fichajes?${q.toString()}`;
  };
}

async function Contenido({ busqueda }: { busqueda: Busqueda }) {
  const params = await busqueda;
  await connection(); // "hoy" depende de la hora actual
  const supabase = await crearClienteServidor();
  const tz = await tzDeEmpresa(supabase);
  const { filtros, aviso } = parsearFiltros(
    params,
    diaLocal(new Date().toISOString(), tz),
  );
  const datos = await cargarPanelFichajes(supabase, filtros);
  return (
    <>
      <FiltrosFichajes
        objetivos={datos.objetivos}
        guardias={datos.guardias}
        filtros={filtros}
        aviso={aviso}
      />
      <ListaTurnos turnos={datos.pagina.items} tz={datos.tz} />
      <PaginacionFichajes
        pagina={datos.pagina.pagina}
        paginas={datos.pagina.paginas}
        total={datos.pagina.total}
        tamano={TAMANO_PAGINA}
        hrefDe={hrefDe(filtros)}
      />
    </>
  );
}

export default function PaginaFichajes({
  searchParams,
}: {
  searchParams: Busqueda;
}) {
  return (
    <>
      <PageHeader
        titulo="Fichajes"
        descripcion="Turnos de los guardias (ingreso y egreso) por día local de la empresa. Los registros no se modifican: las correcciones quedan vinculadas con su motivo."
      />
      <Suspense
        fallback={
          <>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-96 w-full" />
          </>
        }
      >
        <Contenido busqueda={searchParams} />
      </Suspense>
    </>
  );
}
