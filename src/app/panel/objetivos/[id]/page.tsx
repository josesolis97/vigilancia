import { notFound } from "next/navigation";
import { Suspense } from "react";

import { obtenerDetalleObjetivo } from "@/features/objetivos/application/consultas";
import { DetalleObjetivo } from "@/features/objetivos/ui/detalle-objetivo";
import { crearClienteServidor } from "@/shared/supabase/servidor";

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const [detalle, { data }] = await Promise.all([
    obtenerDetalleObjetivo(id),
    supabase.auth.getClaims(),
  ]);
  if (!detalle) notFound();
  return (
    <DetalleObjetivo {...detalle} esAdmin={data?.claims?.rol === "admin"} />
  );
}

export default function PaginaObjetivo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main>
      <Suspense fallback={<p>Cargando...</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}
