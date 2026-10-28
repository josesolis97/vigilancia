import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  objetivosParaFiltro,
  tzDeEmpresa,
} from "@/features/dashboard/application/consultas";
import { FormularioReporte } from "@/features/reportes/ui/formulario-reporte";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { diaLocal } from "@/shared/tiempo/rango";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Reportes" };

async function Contenido() {
  await connection();
  const supabase = await crearClienteServidor();
  const [objetivos, tz] = await Promise.all([
    objetivosParaFiltro(supabase),
    tzDeEmpresa(supabase),
  ]);
  return (
    <FormularioReporte
      objetivos={objetivos}
      hoy={diaLocal(new Date().toISOString(), tz)}
    />
  );
}

export default function PaginaReportes() {
  return (
    <>
      <PageHeader
        titulo="Reportes"
        descripcion="Generá un PDF de la actividad de un objetivo: fichajes, rondas y novedades de un rango de fechas."
      />
      <Suspense
        fallback={
          <div aria-busy="true" aria-label="Cargando el formulario">
            <Skeleton className="h-80 max-w-2xl" />
          </div>
        }
      >
        <Contenido />
      </Suspense>
    </>
  );
}
