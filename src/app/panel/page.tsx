import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { cargarPanel } from "@/features/dashboard/application/acciones";
import {
  objetivosParaFiltro,
  obtenerPanel,
  tzDeEmpresa,
} from "@/features/dashboard/application/consultas";
import { parseObjetivoId } from "@/features/dashboard/domain/panel";
import { PanelEnVivo } from "@/features/dashboard/ui/panel-en-vivo";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Panel" };

type Busqueda = Promise<{ objetivo?: string | string[] }>;

async function Contenido({ busqueda }: { busqueda: Busqueda }) {
  const q = await busqueda;
  await connection();
  const supabase = await crearClienteServidor();
  const [objetivos, tz] = await Promise.all([
    objetivosParaFiltro(supabase),
    tzDeEmpresa(supabase),
  ]);
  // Solo un objetivo que el usuario puede ver (RLS) es un filtro valido.
  const pedido = parseObjetivoId(q.objetivo);
  const objetivoId =
    pedido && objetivos.some((o) => o.id === pedido) ? pedido : null;
  const datos = await obtenerPanel(supabase, { objetivoId });
  return (
    <PanelEnVivo
      // Otro filtro = otro estado: se reinicia el contenedor con los datos del servidor.
      key={objetivoId ?? "todos"}
      inicial={datos}
      generadoEn={new Date().toISOString()}
      objetivoId={objetivoId}
      objetivos={objetivos}
      tz={tz}
      cargar={cargarPanel}
    />
  );
}

function Esqueleto() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando el panel">
      <Skeleton className="h-9 w-72" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Skeleton className="h-96 xl:col-span-3" />
        <Skeleton className="h-96 xl:col-span-2" />
      </div>
    </div>
  );
}

export default function PaginaPanel({
  searchParams,
}: {
  searchParams: Busqueda;
}) {
  return (
    <>
      <PageHeader
        titulo="Panel operativo"
        descripcion="Guardias en turno, rondas del día, novedades y escaneos inválidos, actualizados en vivo."
      />
      <Suspense fallback={<Esqueleto />}>
        <Contenido busqueda={searchParams} />
      </Suspense>
    </>
  );
}
