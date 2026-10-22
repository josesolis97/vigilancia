import type { Metadata } from "next";
import { Suspense } from "react";

import { listarObjetivos } from "@/features/objetivos/application/consultas";
import { DialogoNuevoObjetivo } from "@/features/objetivos/ui/dialogo-nuevo-objetivo";
import { ListaObjetivos } from "@/features/objetivos/ui/lista-objetivos";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Objetivos" };

async function Contenido() {
  const supabase = await crearClienteServidor();
  const [objetivos, { data }] = await Promise.all([
    listarObjetivos(),
    supabase.auth.getClaims(),
  ]);
  const esAdmin = data?.claims?.rol === "admin";
  return (
    <>
      <PageHeader
        titulo="Objetivos"
        descripcion="Puestos y sitios vigilados, con sus puntos de control y guardias asignados."
        acciones={esAdmin ? <DialogoNuevoObjetivo /> : undefined}
      />
      <ListaObjetivos objetivos={objetivos} />
    </>
  );
}

function Esqueleto() {
  return (
    <>
      <PageHeader titulo="Objetivos" />
      <Skeleton className="h-64 w-full" />
    </>
  );
}

export default function PaginaObjetivos() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
